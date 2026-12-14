#!/usr/bin/env python3
"""Plan a serial comparison. Only --execute --evidence NEW.jsonl dispatches on trusted testbed main."""
import argparse
from datetime import datetime
import fcntl
import json
import os
from pathlib import Path
import re
from statistics import median
import subprocess
import sys
import time

import qualify as q

STABLE = '76df9a0d4636bcedaa4271df5a97749b18adabf5'
REFERENCE = 'bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3'
ROOT = f'repos/{q.REPO}'
BULK, ORDER, GITEA = 'repro-many-files', 'repro-preserve-order', 'repro-gitea-overwrite'
# Job, timed step, then required assertions and cleanup. Gitea times the entire lifecycle.
STEPS = {
    BULK: ('repro', 'Attempt release with many assets', 'Assert all assets uploaded', 'Cleanup release and tag'),
    ORDER: ('repro', 'Attempt release', 'Summarize preserve_order outcome', 'Cleanup draft release'),
    GITEA: ('overwrite', 'Run Gitea overwrite lifecycle'),
}
GAP = 180  # seconds after completion, not between dispatch acknowledgements


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def schedule(refs, rotations):
    cases = [(name, dict(inputs)) for name, inputs in q.cases('legacy') if name in STEPS]
    require(cases == [(BULK, {}), (ORDER, {})] + [(GITEA, {'gitea_version': v, 'expected_second_run': 'success'})
                                               for v in ('1.24.7', '1.26.4')], 'unexpected legacy fixture set')
    cases[0][1]['asset_count'] = '24'  # keep 105 for the standalone pagination gate
    roles = list(refs)
    for rotation in range(1, rotations + 1):
        for role in roles:
            for name, inputs in cases:
                workload = f"gitea-{inputs['gitea_version']}" if name == GITEA else 'ordered' if name == ORDER else 'bulk-24'
                yield dict(rotation=rotation, role=role, action_ref=refs[role], workflow=name, inputs=inputs, workload=workload)
        roles = roles[1:] + roles[:1]


def score(base, candidate):
    center = median(base)
    mad = median(abs(x - center) for x in base)
    allowance = max(1, min(2 * mad, 0.10 * center))
    deltas = [x - y for x, y in zip(candidate, base)]
    return dict(baseline_s=base, candidate_s=candidate, paired_deltas_s=deltas, median_delta_s=median(deltas),
                mad_s=mad, allowance_s=allowance, passed=median(deltas) <= allowance)


def timestamp(value):
    require(isinstance(value, str) and value.endswith('Z'), 'missing UTC timestamp')
    return datetime.fromisoformat(value[:-1] + '+00:00')


def wall(step):
    start, end = (timestamp(step.get(k)) for k in ('started_at', 'completed_at'))
    require(start.tzinfo and end.tzinfo and start <= end, 'invalid step timestamps')
    return (end - start).total_seconds()


def preflight(header):
    require(os.getenv('GH_HOST', 'github.com') == 'github.com', 'expected github.com')
    repo = q.api(ROOT)
    require(repo['id'] == 999839448 and repo['full_name'] == q.REPO and repo['permissions']['push'],
            'expected testbed and draft visibility')
    require(q.api(f'repos/{q.UPSTREAM}')['id'] == 204253808, 'unexpected upstream')
    for ref in header['refs'].values():
        comparison = q.api(f'repos/{q.UPSTREAM}/compare/{ref}...master?per_page=1')
        require(comparison['base_commit']['sha'] == ref and comparison['status'] in ('ahead', 'identical'),
                f'{ref} is not in upstream master history')


def ready(harness, bulk_ids):
    # The host balance is not the workflow token's balance. Both writers also check the latter before reserving.
    budget = q.api('rate_limit')['resources']['core']
    if budget['remaining'] < 150:
        return f"host REST budget low; reset epoch {budget['reset']}"
    for status in ('queued', 'in_progress', 'requested', 'pending', 'waiting'):
        if q.api(f'{ROOT}/actions/runs?status={status}&per_page=1')['workflow_runs']:
            return 'testbed busy'
    if bulk_ids is not None:
        recent = q.api(f'{ROOT}/actions/workflows/{BULK}.yml/runs?per_page=100')['workflow_runs']
        if any(str(r['id']) not in bulk_ids and time.time() - timestamp(r['updated_at']).timestamp() < 3600 for r in recent):
            return 'keep independent bulk runs (including the 105-file gate) outside this rolling hour'
    require(q.api(f'{ROOT}/immutable-releases')['enabled'] is False, 'immutable testbed')
    require(q.api(f'{ROOT}/git/ref/heads/main')['object']['sha'] == harness, 'use the reviewed checkout of testbed main')


def check_absence(tag):
    # Include drafts, not just the public release-by-tag endpoint. Never delete on the host.
    tags = q.gh('api', '--paginate', f'{ROOT}/releases?per_page=100', '--jq', '.[].tag_name').splitlines()
    refs = q.api(f'{ROOT}/git/matching-refs/tags/{tag}')
    return 'left behind' if tag in tags or any(r['ref'] == 'refs/tags/' + tag for r in refs) else 'absent'


def collect(row, harness):
    name, ref, run_id = row['workflow'], row['action_ref'], row['run_id']
    prefix = {BULK: BULK + '-24', ORDER: ORDER, GITEA: row['workload']}[name]
    deadline = time.monotonic() + 30 * 60
    while True:
        run = q.get_run(run_id)
        require(str(run['id']) == run_id and run['repository']['id'] == 999839448 and run['html_url'] == row['url']
                and run['path'] == f'.github/workflows/{name}.yml' and run['event'] == 'workflow_dispatch'
                and run['head_branch'] == 'main' and run['head_sha'] == harness and run['run_attempt'] == 1,
                'unexpected dispatched run identity')
        if run['status'] == 'completed':
            break
        require(time.monotonic() < deadline, 'run still pending; inspect before taking any action')
        time.sleep(20)
    row.update(conclusion=run['conclusion'], harness_sha=harness, attempt=1, cleanup='unverified')
    if name != GITEA:
        row['fixture'] = ('v335' if name == BULK else 'v645') + f'.{run_id}.1'
        row['cleanup'] = check_absence(row['fixture'])
    result = q.api(f'{ROOT}/actions/runs/{run_id}/attempts/1/jobs?per_page=100')
    jobs = {job['name']: job for job in result['jobs']}
    row['jobs'] = {k: dict(id=j['id'], conclusion=j['conclusion'], steps=j.get('steps', [])) for k, j in jobs.items()}
    require(run['display_title'] == f'{prefix}-{ref}', 'wrong action or fixture')
    require(row['cleanup'] != 'left behind', 'fixture left behind; inspect before cleanup')
    job_name, timed, *checks = STEPS[name]
    expected = {job_name, 'upload-order'} if name == ORDER else {job_name}
    require(result['total_count'] == len(jobs) and jobs.keys() == expected, 'wrong or duplicate jobs')
    for job in jobs.values():
        require(job['run_id'] == int(run_id) and job['run_attempt'] == 1 and job['head_sha'] == harness
                and job['status'] == 'completed', 'wrong job identity')

    def step(label, job=job_name):
        matches = [s for s in jobs[job]['steps'] if s['name'] == label]
        require(len(matches) == 1 and matches[0]['status'] == 'completed', f'missing or ambiguous step: {label}')
        return matches[0]

    if name != GITEA and step('Check repository quota')['conclusion'] == 'failure':
        require(all(step(k)['conclusion'] == 'skipped' for k in ['Reserve run tag', timed, *checks]),
                'unconfirmed reservation after quota failure')
        return 'runner quota check failed before reservation; inspect run and reset before resuming'
    require(run['conclusion'] == 'success' and all(j['conclusion'] == 'success' for j in jobs.values()), 'failed run')
    if name != GITEA:
        checks.extend(['Check repository quota', 'Reserve run tag'])
    if name == ORDER:
        require(step('Assert each upload completed before the next began', 'upload-order')['conclusion'] == 'success',
                'upload sequence not verified')
    for label in ['Verify upstream checkout', timed, *checks]:
        require(step(label)['conclusion'] == 'success', f'unsuccessful step: {label}')
    # Do not persist or echo job logs. Only take the verified checkout receipt and container cleanup marker.
    log = q.gh('api', '--allow-escape-sequences', f"{ROOT}/actions/jobs/{jobs[job_name]['id']}/logs")
    hashes = re.findall(rf'Live revision {ref} bundle ([a-f0-9]{{64}})\s*$', log, re.M)
    require(len(hashes) == 1, 'missing or ambiguous bundle receipt')
    if name == GITEA:
        require('Verified removal of the run-owned Gitea container, volumes and credential directory.' in log,
                'missing Gitea cleanup receipt')
        row['cleanup'] = 'container and volumes removed'
    row.update(bundle_sha256=hashes[0], step=timed, wall_s=wall(step(timed)))


def execute(file, header, plan, resume):
    fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def record(event, **data):
        line = json.dumps(dict(event=event, **data), sort_keys=True)
        file.write(line + '\n')
        file.flush()
        os.fsync(file.fileno())
        print(line, flush=True)

    samples, bulk_ids = [], set()
    if resume:
        history = [json.loads(line) for line in file]
        require(history and history[0] == dict(event='plan', **header), 'resume only the same plan')
        last = history[-1]
        recover = last['event'] == 'failed' and last.get('conclusion') == 'success' and 'run_id' in last
        require(last['event'] == 'paused' or recover,
                'resume only a pre-write pause or a successful run with a recorded receipt')
        samples = [r for r in history if r['event'] == 'sample']
        bulk_ids = {r['run_id'] for r in history if r['event'] == 'receipt' and r['workflow'] == BULK}
        require(len(samples) == history[-1]['index'] < len(plan), 'incomplete pause checkpoint')
        receipts = {r['run_id']: r for r in history if r['event'] == 'receipt'}
        seen = set()
        # A failed log read must not replay a successful mutation. Revalidate the
        # original run, its jobs and fixture cleanup before advancing the plan.
        for i, sample in enumerate([*samples, last] if recover else samples):
            run_id = sample['run_id']
            require(isinstance(run_id, str) and re.fullmatch(r'[1-9]\d*', run_id) and run_id not in seen,
                    'invalid or repeated checkpoint run')
            seen.add(run_id)
            receipt = dict(index=i, **plan[i], run_id=run_id, url=f'https://github.com/{q.REPO}/actions/runs/{run_id}')
            require(receipts.get(run_id) == dict(event='receipt', **receipt), 'checkpoint receipt mismatch')
            # Only re-read the original run. Never redispatch a measured write.
            require(collect(receipt, header['harness_sha']) is None and sample['conclusion'] == 'success',
                    'checkpoint not successful')
            if sample is last:
                receipt['finished'] = time.time()
                record('sample', **receipt)
                samples.append(receipt)
            else:
                require(all(sample[k] == v for k, v in receipt.items()), 'checkpoint evidence changed')
    else:
        record('plan', **header)
    row = {}
    try:
        preflight(header)
        for i in range(len(samples), len(plan)):
            row = dict(index=i, **plan[i])
            if row['workflow'] == BULK and samples:
                previous = next(s for s in reversed(samples) if s['workflow'] == BULK)
                wait = previous['finished'] + GAP - time.time()
                require(wait <= GAP, 'unexpected future completion time')
                time.sleep(max(0, wait))
            reason = ready(header['harness_sha'], bulk_ids if row['workflow'] == BULK else None)
            if reason:
                record('paused', reason=reason, **row)
                return 2
            record('intent', **row)
            run_id = q.dispatch(row['action_ref'], row['workflow'], row['inputs'])
            row.update(run_id=run_id, url=f'https://github.com/{q.REPO}/actions/runs/{run_id}')
            record('receipt', **row)
            require(all(s['run_id'] != run_id for s in samples), 'duplicate run')
            if row['workflow'] == BULK:
                bulk_ids.add(run_id)
            reason = collect(row, header['harness_sha'])
            if reason:
                record('paused', reason=reason, **row)
                return 2
            require(all(s['bundle_sha256'] == row['bundle_sha256'] for s in samples if s['role'] == row['role']),
                    'bundle changed across samples')
            row['finished'] = time.time()
            record('sample', **row)
            samples.append(row)
    except (RuntimeError, OSError, subprocess.CalledProcessError, ValueError, KeyError, TypeError, KeyboardInterrupt) as e:
        record('failed', error=str(e) or type(e).__name__, **row)
        return 1

    passed = True
    for workload in sorted({s['workload'] for s in samples}):
        times = {r: [s['wall_s'] for s in samples if s['workload'] == workload and s['role'] == r] for r in header['refs']}
        for baseline in ('stable', 'reference'):
            result = score(times[baseline], times['candidate'])
            record('score', workload=workload, baseline=baseline, **result)
            passed &= result['passed']
    record('finished', passed=passed)
    return 0 if passed else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action_ref', help='reviewed 40-character upstream master-history SHA')
    parser.add_argument('--rotations', type=int, choices=(1, 2, 3), default=3, help='default 3 (36 runs); fewer for exploration')
    parser.add_argument('--execute', action='store_true', help='dispatch serially with a three-minute minimum bulk cooldown')
    parser.add_argument('--evidence', type=Path, help='new private JSONL ledger (required with --execute)')
    parser.add_argument('--resume', action='store_true', help='resume a pause or re-collect a recorded successful run without dispatching it again')
    args = parser.parse_args()
    refs = dict(stable=STABLE, reference=REFERENCE, candidate=args.action_ref)
    if not re.fullmatch('[a-f0-9]{40}', args.action_ref) or len(set(refs.values())) != 3:
        parser.error('supply a distinct full lowercase candidate commit')
    if args.execute != bool(args.evidence) or (args.resume and not args.execute):
        parser.error('use --execute with --evidence PATH; add --resume only after a pause')
    plan = list(schedule(refs, args.rotations))
    if not args.execute:
        for i, row in enumerate(plan):
            q.emit(index=i, **row)
        return 0
    root = Path(__file__).resolve().parents[1]
    harness = subprocess.check_output(['git', '-C', root, 'rev-parse', 'HEAD'], text=True).strip()
    header = dict(refs=refs, rotations=args.rotations, harness_sha=harness, bulk_gap_s=GAP, runs=len(plan))
    try:
        with args.evidence.open('r+' if args.resume else 'x', encoding='utf-8') as file:
            return execute(file, header, plan, args.resume)
    except (RuntimeError, OSError, ValueError) as e:
        parser.error(str(e))


if __name__ == '__main__':
    sys.exit(main())
