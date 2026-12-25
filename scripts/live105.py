"""Archived v3.1.0 replacement campaign with frozen pins. Not part of a normal release.

Run only from reviewed testbed main. A stopped campaign never redispatches a receipt."""
import argparse
from datetime import datetime
import json
from pathlib import Path
import re
import subprocess
import time

import qualify as q

ROOT = f'repos/{q.REPO}'
STABLE = '76df9a0d4636bcedaa4271df5a97749b18adabf5'
FROZEN = 'bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3'
CANDIDATE = 'b8fc24e13ab96efed5a0dd7ec0e96411a26065e3'


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def plan(with_frozen=False):
    roles = (STABLE, CANDIDATE, FROZEN) if with_frozen else (STABLE, CANDIDATE)
    for pair in range(1, 6):
        for sha in (roles if pair % 2 else reversed(roles)):
            yield pair, sha


def collect(run_id, pair, sha, harness, count=105):
    require(count in (12, 105), 'unsupported profile')
    require(re.fullmatch('[1-9][0-9]*', run_id), 'invalid dispatch receipt')
    run = q.get_run(run_id)
    if run['status'] != 'completed':
        subprocess.run(['gh', 'run', 'watch', run_id, '-R', q.REPO, '--interval', '30', '--exit-status'],
                       check=True, stdout=subprocess.DEVNULL)
        run = q.get_run(run_id)
    # Dispatch metadata can be incomplete while a run is queued. Check the
    # completed receipt in full before accepting evidence or starting another job.
    require(run['head_sha'] == harness and run['head_branch'] == 'main' and run['run_attempt'] == 1
            and run['path'] == '.github/workflows/live105.yml' and run['event'] == 'workflow_dispatch'
            and run['display_title'] == f'live{count}-{pair}-{sha}' and str(run['id']) == run_id,
            'unexpected run identity')
    require(run['conclusion'] == 'success', 'failed run; inspect original receipt')
    job, = q.api(f'{ROOT}/actions/runs/{run_id}/attempts/1/jobs')['jobs']
    require(job['conclusion'] == 'success' and job['head_sha'] == harness
            and all(step['conclusion'] == 'success' for step in job['steps']), 'incomplete job')
    log = q.gh('api', '--allow-escape-sequences', f"{ROOT}/actions/jobs/{job['id']}/logs")
    payload, = re.findall(f' LIVE{count} ' + r'(\{[^\r\n]+\})\s*$', log, re.M)
    sample = json.loads(payload)
    require(sample['runId'] == int(run_id) and sample['pair'] == pair and sample['sha'] == sha
            and sample['cleanup'] is True and 'Verified release and tag absence' in log, 'invalid receipt')
    require(all(sample[phase]['verified'] == count for phase in ('create','replace')), 'wrong fixture size')
    tag = f'perf{count}-{run_id}-1'
    tags = q.gh('api', '--paginate', f'{ROOT}/releases?per_page=100', '--jq', '.[].tag_name').splitlines()
    require(tag not in tags and not q.api(f'{ROOT}/git/matching-refs/tags/{tag}'), 'fixture still present')
    return sample, datetime.fromisoformat(run['updated_at'].replace('Z', '+00:00')).timestamp()


def execute(directory, resume=False, single_wave=False, with_frozen=False):
    profile = (12,) if single_wave else ()
    harness = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    ledger = directory / 'samples.jsonl'
    if resume:
        require((directory / 'harness').read_text().strip() == harness, 'harness changed')
        require((directory / 'single-wave').exists() == single_wave, 'profile changed')
        require((directory / 'with-frozen').exists() == with_frozen, 'comparison changed')
    else:
        directory.mkdir()
        (directory / 'harness').write_text(harness + '\n')
        if single_wave:
            (directory / 'single-wave').touch(exist_ok=False)
        if with_frozen:
            (directory / 'with-frozen').touch(exist_ok=False)
    previous = ledger.read_text().splitlines() if ledger.exists() else []
    for i, (pair, sha) in enumerate(plan(with_frozen)):
        path = directory / str(i + 1)
        intent, receipt = path.with_suffix('.intent'), path.with_suffix('.receipt')
        if receipt.exists():
            require(intent.read_text().strip() == f'{pair} {sha}', 'wrong intent')
            run_id = receipt.read_text().strip()
            sample, completed = collect(run_id, pair, sha, harness, *profile)
            if i < len(previous):
                require(sample == json.loads(previous[i]), 'sample changed')
            else:
                with ledger.open('a') as out:
                    print(json.dumps(sample), file=out)
            print('reconciled', pair, sha, run_id, flush=True)
            continue
        require(i >= len(previous) and not intent.exists(), 'missing receipt; never repeat ambiguous dispatch')
        if i:
            # A full hour for bulk runs. Only separate 12-file diagnostics
            # use the smaller testbed lane's three-minute minimum.
            time.sleep(max(0, completed + (190 if single_wave else 3660) - time.time()))
        require(q.api(f'{ROOT}/git/ref/heads/main')['object']['sha'] == harness, 'testbed main moved')
        require(q.api(f'repos/{q.UPSTREAM}/commits/master')['sha'] == CANDIDATE, 'frozen upstream changed')
        require(q.api(f'{ROOT}/immutable-releases')['enabled'] is False, 'immutable testbed')
        for status in ('queued', 'in_progress', 'waiting', 'requested', 'pending'):
            require(not q.api(f'{ROOT}/actions/runs?status={status}&per_page=1')['workflow_runs'], 'testbed busy')
        with intent.open('x') as out:
            print(pair, sha, file=out)
        inputs = {'pair': str(pair), 'action_repository': q.UPSTREAM}
        if single_wave:
            inputs['single_wave'] = 'true'
        run_id = q.dispatch(sha, 'live105', inputs)
        receipt.write_text(run_id + '\n')
        sample, completed = collect(run_id, pair, sha, harness, *profile)
        with ledger.open('a') as out:
            print(json.dumps(sample), file=out)
        print('verified', pair, sha, run_id, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--execute', type=Path, metavar='NEW_DIRECTORY')
    mode.add_argument('--resume', type=Path, metavar='EXISTING_DIRECTORY')
    parser.add_argument('--single-wave', action='store_true', help='independent 12-file diagnostic, never a bulk score')
    parser.add_argument('--with-frozen', action='store_true', help='include an independent frozen control per pair')
    args = parser.parse_args()
    if args.execute or args.resume:
        execute(args.execute or args.resume, bool(args.resume), args.single_wave, args.with_frozen)
    else:
        for entry in plan(args.with_frozen):
            print(*entry)
