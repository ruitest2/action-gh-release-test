#!/usr/bin/env python3
"""Score one complete interleaved live105 JSONL ledger, without contacting GitHub.

Archived v3.1.0 replacement campaign with frozen pins. Not part of a normal release."""
import json
import math
import re
from statistics import median
import sys

BUILDS = {
    'stable': dict(sha='76df9a0d4636bcedaa4271df5a97749b18adabf5',
                   bundleSha256='e83ecc7d564bff536a2fd9f7fe971838ec453f3c5732f25344b013b2c5807eba'),
    'candidate': dict(sha='b8fc24e13ab96efed5a0dd7ec0e96411a26065e3',
                      bundleSha256='7d835dc71b530e3f4b027b86ac086ec9ed68ee9e711d1c97138fe929e13bf369'),
}
# Offline replay only. A single ledger must use a single pinned pair.
HISTORICAL = dict(sha='aa29aa0c8101f78575350c106ba845ed032368cc',
                  bundleSha256='cedfe7bf540916fdcabb823cdf757dc8b4eef3e343f03d6e5bda7d16f277699a')
PRIOR = dict(BUILDS['candidate'], sha='b98ebead2a30fbc378a4972d25146e1605fbbc3b')
FROZEN = dict(HISTORICAL, sha='bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3')
PHASES = ('create', 'replace')
RESOURCES = ('peakRssKiB', 'peakOpenFiles', 'openAtExit', 'peakActive', 'requests')
KINDS = ('upload', 'delete', 'other')


def unique_object(items):
    obj = dict(items)
    if len(obj) != len(items):
        raise ValueError('duplicate JSON field')
    return obj


def number(x):
    return type(x) in (int, float) and math.isfinite(x)


def validate_phase(row, phase, role):
    if not all(type(row[k]) is int for k in (*RESOURCES, 'verified', 'releaseId')) or not (
            row['verified'] == 105 and row['releaseId'] > 0 and row['peakRssKiB'] > 0 and row['openAtExit'] == 0
            and 0 < row['peakOpenFiles'] <= (8 if role == 'candidate' else 105)
            and 0 < row['peakActive'] <= 64
            and re.fullmatch('[0-9a-f]{64}', row['manifestSha256'])):
        raise ValueError('invalid phase receipt')
    for key in ('inflight', 'pending', 'failures'):
        if type(row[key]) is not int or row[key] != 0:
            raise ValueError('failed or unfinished request')
    wall, idle = row['wallMs'], row['idleMs']
    if row['pauses'] != (1 if phase == 'create' else 3) or idle < row['pauses'] * 60990 or row['opened'] < 105:
        raise ValueError('incomplete pacing or file telemetry')
    if (not all(number(row[k]) and 0 < row[k] <= wall for k in ('wallMs', 'activeMs', 'first24Ms'))
            or not number(idle) or not 0 <= idle < wall
            or not math.isclose(row['activeMs'], wall - idle, rel_tol=0, abs_tol=1e-6)):
        raise ValueError('invalid timings')
    times = row['latencies']
    if not isinstance(times, dict) or times.keys() != set(KINDS) or not all(
            isinstance(xs, list) and all(number(x) and 0 <= x <= wall for x in xs) for xs in times.values()):
        raise ValueError('invalid latencies')
    if (len(times['upload']) != 105 or len(times['delete']) != (105 if phase == 'replace' else 0)
            or row['requests'] != sum(map(len, times.values()))):
        raise ValueError('incomplete request accounting')


def stats(values):
    center = median(values)
    return dict(values=values, median=center, mad=median(abs(x - center) for x in values),
                min=min(values), max=max(values))


def latency(rows, kind):
    values = sorted(x for row in rows for x in row['latencies'][kind])
    n = len(values)
    return dict(count=n, p50=median(values) if n else None, p95=values[math.ceil(.95 * n) - 1] if n else None)


def describe(rows):
    return {**{k: stats([row[k] for row in rows]) for k in ('wallMs', 'activeMs', 'idleMs', 'first24Ms', *RESOURCES)},
            'latenciesMs': {kind: latency(rows, kind) for kind in KINDS}}


def paired(stable, candidate, delta=False):
    center, mad = stable['median'], stable['mad']
    pairs = zip(stable['values'], candidate['values'])
    if delta:
        # compare-live.py's live timestamp floor, in milliseconds without rounding to seconds.
        limit = max(1000, min(2 * mad, 0.1 * center))
        result = stats([b - a for a, b in pairs])
    else:
        limit = 1 + min(.1, 2 * mad / center)
        result = stats([b / a for a, b in pairs])
    return dict(result, limit=limit, passed=result['median'] <= limit)


def every_pair(stable, candidate, limit):
    failed = [i for i, (a, b) in enumerate(zip(stable['values'], candidate['values']), 1) if b > limit(a)]
    return dict(passed=not failed, failedPairs=failed)


def score_phase(rows, phase):
    stable, candidate = [describe([r[phase] for r in rows if r['role'] == role]) for role in BUILDS]
    gates = dict(wallRatio=paired(stable['wallMs'], candidate['wallMs']),
                 wallDeltaMs=paired(stable['wallMs'], candidate['wallMs'], delta=True),
                 activeRatio=paired(stable['activeMs'], candidate['activeMs']),
                 peakRssKiB=every_pair(stable['peakRssKiB'], candidate['peakRssKiB'], lambda x: x + max(16384, .1 * x)),
                 requests=every_pair(stable['requests'], candidate['requests'], lambda x: x))
    return dict(passed=all(g['passed'] for g in gates.values()), gates=gates, stable=stable, candidate=candidate,
                manifestSha256=rows[0][phase]['manifestSha256'],
                first24Ratio=dict(paired(stable['first24Ms'], candidate['first24Ms']), diagnosticOnly=True))


def score(rows):
    if len(rows) != 10:
        raise ValueError('expected five complete pairs')
    builds = BUILDS
    for previous in (HISTORICAL, PRIOR):
        if rows[1]['sha'] == previous['sha']:
            builds = dict(BUILDS, candidate=previous)
    runs, run_ids, releases = [], set(), set()
    for i, row in enumerate(rows):
        pair = 1 + i // 2
        order = ('stable', 'candidate') if pair % 2 else ('candidate', 'stable')
        role = order[i % 2]
        if (type(row['pair']) is not int or row['pair'] != pair or row['role'] != role or row['cleanup'] is not True
                or any(row[k] != v for k, v in builds[role].items()) or type(row['runId']) is not int
                or row['runId'] <= 0 or row['runId'] in run_ids):
            raise ValueError('wrong sample order, identity or cleanup')
        run_ids.add(row['runId'])
        for phase in PHASES:
            validate_phase(row[phase], phase, role)
            if row[phase]['manifestSha256'] != rows[0][phase]['manifestSha256']:
                raise ValueError('workload changed')
        release = row['create']['releaseId']
        if (release in releases or release != row['replace']['releaseId']
                or row['create']['manifestSha256'] == row['replace']['manifestSha256']):
            raise ValueError('wrong replacement fixture')
        releases.add(release)
        runs.append(dict(pair=pair, role=role, runId=row['runId'], releaseId=release))
    phases = {phase: score_phase(rows, phase) for phase in PHASES}
    return dict(passed=all(p['passed'] for p in phases.values()), builds=builds, runs=runs, **phases)


def compare_policies(rows):
    """Never replace the original verdict with the proposed replacement exception."""
    if len(rows) != 15 or len({r['runId'] for r in rows}) != 15 or len({r['create']['releaseId'] for r in rows}) != 15:
        raise ValueError('need five independent triplets')
    for i, row in enumerate(rows):
        pair = 1 + i // 3
        order = ('stable', 'candidate', 'frozen') if pair % 2 else ('frozen', 'candidate', 'stable')
        if row['role'] != order[i % 3] or row['pair'] != pair:
            raise ValueError('wrong comparison order')
    original = score([r for r in rows if r['role'] != 'frozen'])
    if original['builds'] != BUILDS:
        raise ValueError('not the current candidate')
    paired_rows = []
    for r in rows:
        if r['role'] == 'stable':
            continue
        if r['role'] == 'frozen':
            if any(r[k] != v for k, v in FROZEN.items()) or r['cleanup'] is not True or type(r['runId']) is not int or r['runId'] <= 0:
                raise ValueError('unverified frozen receipt')
            for phase in PHASES:
                validate_phase(r[phase], phase, 'candidate')
                if r[phase]['manifestSha256'] != original[phase]['manifestSha256']:
                    raise ValueError('different workload')
            if r['create']['releaseId'] != r['replace']['releaseId']:
                raise ValueError('wrong release')
            paired_rows.append(dict(r, role='stable'))
        else:
            paired_rows.append(r)
    comparison = score_phase(paired_rows, 'replace')
    candidate = [r['replace'] for r in rows if r['role'] == 'candidate']
    floors = [(sum(p['latencies']['delete']) + sum(p['latencies']['upload'])) / 8 for p in candidate]
    if min(floors) <= 0:
        raise ValueError('invalid service floor')
    overhead = stats([p['activeMs'] / floor for p, floor in zip(candidate, floors)])
    proposed = original['create']['passed'] and comparison['passed'] and overhead['median'] <= 1.25
    return dict(original=original, frozen=FROZEN, replacementVsFrozen=comparison,
                serviceFloorMs=stats(floors), activeOverFloor=overhead, limit=1.25,
                proposedLivePassed=proposed, passed=original['passed'])

def main(args):
    if len(args) != 1:
        print('Usage: live105-score.py SAMPLES.jsonl', file=sys.stderr)
        return 2
    try:
        with open(args[0], encoding='utf-8') as file:
            rows = [json.loads(line, object_pairs_hook=unique_object) for line in file]
        result = compare_policies(rows) if len(rows) == 15 else score(rows)
        print(json.dumps(result, allow_nan=False))
        return 0 if result['passed'] else 1
    except (OSError, ValueError, KeyError, TypeError, OverflowError, RecursionError):
        # Neither a file path nor malformed input is safe to echo.
        print(json.dumps(dict(passed=False, error='invalid or incomplete live105 evidence')))
        return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
