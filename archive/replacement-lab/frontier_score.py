"""Validate a complete offline study. Report failures, never grant release clearance."""
import csv
import json
import math
from collections import defaultdict
from pathlib import Path
from statistics import median
import sys


WIDTHS = (4, 8, 12, 16, 20, 24, 32, 64)
HASHES = {
    'stable': 'e83ecc7d564bff536a2fd9f7fe971838ec453f3c5732f25344b013b2c5807eba',
    'frozen': 'cedfe7bf540916fdcabb823cdf757dc8b4eef3e343f03d6e5bda7d16f277699a',
    'prototype': '52adbf1f94401af60aa9a01decec374c10a6df46410e8618f226dee2f4169247',
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    with Path(path).open(newline='') as stream:
        if Path(path).suffix == '.csv':
            # Historical projection: no bundle digest or temporary-name counter.
            for row in csv.DictReader(stream):
                if row['suite'] != 'frontier':
                    continue
                require(row['rerun'] == 'False', 'unexpected rerun')
                row['rerun'] = False
                for key in ('round', 'width', 'count', 'ms', 'code', 'downloaded',
                            'openAtExit', 'unfinished', 'corrupt', 'gone', 'missing',
                            'unchangedIds', 'requests', 'peakRssKiB', 'peakGone',
                            'peakExposed', 'peakOpenFiles', 'deleted', 'peakMissing', 'peakActive'):
                    row[key] = int(row[key])
                if row['policy'] == 'digest':
                    row['percent'] = int(row['percent'])
                for key in ('wallMs', 'cpuMs', 'longestGapMs'):
                    row[key] = json.loads(row[key])
                yield row
        else:
            for line in stream:
                row = json.loads(line)
                require(row['bundle'] == HASHES[row['build']], 'unexpected bundle')
                require(not any(row[k] for k in ('temporary', 'emfile', 'socketEmfile')), 'incomplete run')
                yield row


def modes():
    reference = {('stable', 105), ('frozen', 8)}
    grid = reference | {('fixed', cap) for cap in WIDTHS}
    policies = {(policy, cap) for policy in ('early', 'adaptive', 'finish', 'state') for cap in (8, 32)}
    yield 'published', grid | policies
    yield 'draft', grid | {('state', 8), ('state', 32)}
    for name in ('small', 'hundreds', 'mixed'):
        yield name, grid
    yield 'latency-step', grid | policies
    for percent in range(0, 101, 25):
        yield f'reuse-{percent}', reference | {('digest', 8), ('digest', 24)}


def summarize(rows):
    cells = defaultdict(lambda: defaultdict(list))
    for r in rows:
        require(math.isfinite(r['wallMs']) and r['wallMs'] > 0, 'invalid duration')
        require(r['code'] == 0 and not r['rerun'] and not r['signal'], 'unexpected failure or rerun')
        require(r['downloaded'] == r['count'] and not any(r[k] for k in (
            'openAtExit', 'unfinished', 'corrupt', 'gone', 'missing')), 'incomplete run')
        policy = r['policy']
        expected = policy if policy in ('stable', 'frozen') else 'prototype'
        require(r['build'] == expected, 'mislabeled bundle')
        require(r['unchangedIds'] == (r['percent'] if policy == 'digest' else 0), 'unexpected reuse')
        group = cells[r['name']][policy, r['width']]
        require(r['round'] == len(group) + 1, 'duplicate, missing or misordered pair')
        group.append(r)
    require(set(cells) == set(dict(modes())), 'unexpected workload set')
    for name, expected in modes():
        groups = cells[name]
        require(set(groups) == expected and all(len(g) == 5 for g in groups.values()), f'incomplete workload: {name}')
        base = groups['stable', 105]
        center = median(r['wallMs'] for r in base)
        allowance = min(.1, 2 * median(abs(r['wallMs'] - center) for r in base) / center)
        for (policy, width), batch in groups.items():
            pairs = list(zip(base, batch))
            require(all((a['count'], a['ms'], a['kind']) == (b['count'], b['ms'], b['kind']) for a, b in pairs), 'unpaired workload')
            delta = median(b['wallMs'] / a['wallMs'] for a, b in pairs) - 1
            wall = median(r['wallMs'] for r in batch)
            peak = lambda key: max(r[key] for r in batch)
            flags = []
            if delta > allowance:
                flags.append('time')
            if any(b['requests'] > a['requests'] for a, b in pairs):
                flags.append('calls')
            if any(b['peakRssKiB'] > a['peakRssKiB'] + max(16384, .1 * a['peakRssKiB']) for a, b in pairs):
                flags.append('RSS')
            if max(peak('peakGone'), peak('peakExposed')) > 8:
                flags.append('exposure')
            if peak('peakOpenFiles') > 8:
                flags.append('handles')
            if peak('unchangedIds'):
                flags.append('different ID contract')
            yield dict(workload=name, policy=policy, width=width if policy != 'stable' else 'unbounded',
                       wall_ms=round(wall, 2), mad_ms=round(median(abs(r['wallMs'] - wall) for r in batch), 2),
                       delta_pct=round(100 * delta, 2), allowance_pct=round(100 * allowance, 2),
                       calls=peak('requests'), deleted=peak('deleted'), peak_missing=peak('peakMissing'),
                       longest_gap_ms=round(peak('longestGapMs'), 2), exposed=peak('peakExposed'),
                       files=peak('peakOpenFiles'), http=peak('peakActive'), rss_mib=round(peak('peakRssKiB') / 1024, 1),
                       cpu_ms=round(median(r['cpuMs'] for r in batch), 2), flags='; '.join(flags))


if __name__ == '__main__':
    results = list(summarize(read(sys.argv[1])))
    writer = csv.DictWriter(sys.stdout, fieldnames=results[0].keys(), lineterminator='\n')
    writer.writeheader()
    writer.writerows(results)
