"""Same-runner comparison with the released version; never replace or erase an independent cold-run score."""
import hashlib
import json
import os
from pathlib import Path
import re
from statistics import median
import subprocess
import tempfile

RELEASED = json.loads(Path(__file__).with_name('released.json').read_text())
ROLES = ['stable', 'candidate']


def verify(role, sha):
    def git(*args):
        return subprocess.check_output(['git', '-C', role, *args], text=True).strip()

    if not re.fullmatch('[0-9a-f]{40}', sha) or git('rev-parse', 'HEAD') != sha:
        raise ValueError(f'unexpected {role} revision')
    for path in ('action.yml', 'dist/index.js'):
        if git('hash-object', '--no-filters', path) != git('rev-parse', 'HEAD:' + path):
            raise ValueError(f'uncommitted {role} {path}')
    if not re.search(r'''^runs:\s*\n\s+using:\s*['"]?node24['"]?\s*\n\s+main:\s*['"]?dist/index\.js['"]?\s*$''',
                     (Path(role) / 'action.yml').read_text(), re.M):
        raise ValueError('unexpected runtime')
    bundle = Path(role).resolve() / 'dist/index.js'
    print('Gitea revision', role, sha, hashlib.sha256(bundle.read_bytes()).hexdigest(), flush=True)
    return str(bundle)


def durations(raw):
    start, first, created, second, replaced, end = [round(float(v) * 1_000_000) for v in raw.splitlines()]
    if not start < first < created <= second < replaced < end:
        raise ValueError('invalid lifecycle timestamps')
    return dict(setup=first - start, create=created - first, overwrite=replaced - second,
                verification_cleanup=second - created + end - replaced, lifecycle=end - start)


def score(base, candidate):
    if len(base) != 6 or len(candidate) != 6:
        raise ValueError('incomplete six-round comparison')
    center = median(base)
    allowance = min(0.1, 2 * median(abs(x - center) for x in base) / center)
    delta = median(a / b for a, b in zip(candidate, base)) - 1
    return dict(stable_us=center, final_us=median(candidate), delta=delta, allowance=allowance, passed=delta <= allowance)


def report(samples):
    passed = True
    # Lifecycle includes container startup, which varies far more than the action. Report it, never gate on it.
    for key, gate in (('create', True), ('overwrite', True), ('lifecycle', False)):
        result = score(*[[row[key] for row in samples[role]] for role in ROLES])
        if not gate:
            del result['passed']
        print('Gitea score' if gate else 'Gitea diagnostic', key, 'against', RELEASED['version'], json.dumps(result))
        passed &= result.get('passed', True)
    return passed


def main():
    roles = ROLES
    refs = dict(stable=RELEASED['sha'], candidate=os.environ['CANDIDATE'])
    builds = {role: verify(role, refs[role]) for role in roles}
    samples = {role: [] for role in roles}
    with tempfile.TemporaryDirectory() as directory:
        for i in range(6):
            for role in roles:
                path = Path(directory) / f'{role}-{i}'
                env = dict(os.environ, ACTION_REF=refs[role], ACTION_REPOSITORY='softprops/action-gh-release',
                           ACTION_BUNDLE=builds[role], EXPECTED_SECOND_RUN='success', KEEP_CONTAINER_LOGS='false',
                           TIMING_FILE=str(path), GITEA_SAMPLE=f'{role}-{i}')
                subprocess.run(['scripts/gitea-overwrite-harness.sh'], env=env, check=True)
                sample = durations(path.read_text())
                samples[role].append(sample)
                print('Gitea sample', json.dumps(dict(role=role, round=i, us=sample)), flush=True)
            roles = roles[1:] + roles[:1]
    return 0 if report(samples) else 1


if __name__ == '__main__':
    raise SystemExit(main())
