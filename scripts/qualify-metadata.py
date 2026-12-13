"""Host: dispatch <upstream SHA>. CI uses only the job's own GITHUB_TOKEN."""
import json
import os
import re
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path

REPO = "ruitest2/action-gh-release-test"
API = f"repos/{REPO}"
UPSTREAM = "softprops/action-gh-release"
STABLE = "8a0cd651e5b2365bd640854a3fa5dfc70e4875f3"
# Two reachable off-main commits with workflows different from main and each other.
OLD = "16bac14afebd723a855b9c9838159d51ab720511"
RESTRICTED = "1d2edaae843b34bbb42ad46258519b83089f7cce"


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def gh(*args, payload=None, error=None):
    p = subprocess.run(["gh", *args], input=None if payload is None else json.dumps(payload),
                       text=True, capture_output=True, check=False)
    if error is not None:
        require(p.returncode != 0 and f"(HTTP {error})" in p.stderr,
                f"expected HTTP {error}, got {p.returncode}: {p.stderr}")
    elif p.returncode:
        raise RuntimeError(p.stderr.strip())
    return p.stdout


def api(path, method="GET", payload=None, **kwargs):
    args = ["api", f"{API}/{path}", "-X", method]
    if payload is not None:
        args += ["--input", "-"]
    raw = gh(*args, payload=payload, **kwargs)
    return json.loads(raw) if raw and not kwargs else None


def tag(suffix):
    return f"qm-{seed}-{suffix}"


def validated_id(value):
    require(re.fullmatch(r"[1-9][0-9]*", str(value)), "invalid release ID")
    return str(value)


def release(rid, suffix):
    result = api(f"releases/{validated_id(rid)}")
    require(result['tag_name'] == tag(suffix), f"release {rid} not owned by {tag(suffix)}")
    return result


def validate_ref(ref):
    require(re.fullmatch(r"[0-9a-f]{40}", ref), "expected a full lowercase upstream commit SHA")
    # A fork PR's commit object can resolve in the upstream network. Only run master history.
    status = gh("api", f"repos/{UPSTREAM}/compare/{ref}...master", "--jq", ".status").strip()
    require(status in ("ahead", "identical"), "action_ref is not part of upstream master history")


def remove(suffix, rid, sha):
    name = tag(suffix)
    if rid:
        release(rid, suffix)
        api(f"releases/{rid}", "DELETE")
        api(f"releases/{rid}", error=404)
    path = f"git/ref/tags/{name}"
    if ref_exists(name):
        require(api(path)['object']['sha'] == sha, f"unexpected target for {name}")
        api(f"git/refs/tags/{name}", "DELETE")
    api(path, error=404)


def ref_exists(name):
    # Do not confuse absent refs with auth, transient or network failures.
    p = subprocess.run(["gh", "api", f"{API}/git/ref/tags/{name}", "--silent"], capture_output=True, text=True)
    if p.returncode:
        require("(HTTP 404)" in p.stderr, p.stderr)
    return p.returncode == 0


def dispatch(ref):
    validate_ref(ref)
    ids = {}
    for suffix in ("published", "draft"):
        require(not ref_exists(tag(suffix)), "fixture tag collision")
    try:
        for suffix in ("published", "draft"):
            r = api("releases", "POST", {"tag_name": tag(suffix), "target_commitish": OLD,
                    "draft": suffix == "draft", "prerelease": True, "name": "Original",
                    "body": marker, "make_latest": "false"})
            ids[suffix] = str(r['id'])
            print(f"seed {tag(suffix)} id={r['id']} target={OLD}", file=sys.stderr)
        with tempfile.TemporaryDirectory() as directory:
            asset = Path(directory) / "asset.txt"
            asset.write_bytes(b"original bytes")
            gh("release", "upload", tag("published"), str(asset), "-R", REPO)
    except BaseException:
        for suffix, rid in ids.items():
            remove(suffix, rid, OLD)
        raise
    # Once dispatch is attempted, a transport error does not prove the run wasn't queued.
    url = gh("workflow", "run", "qualify-metadata.yml", "-R", REPO, "--ref", "main",
             "-f", f"action_ref={ref}", "-f", f"seed={seed}", "-f", f"published_id={ids['published']}",
             "-f", f"draft_id={ids['draft']}").strip()
    require(re.fullmatch(rf"https://github\.com/{REPO}/actions/runs/[0-9]+", url),
            f"dispatch response ambiguous; inspect runs for {seed} before removing the recorded IDs")
    print(url)


def seeded(suffix):
    return release(os.environ[f"{suffix.upper()}_ID"], suffix)


def names(r):
    return sorted(a['name'] for a in r['assets'])


def bytes_of(r):
    require(names(r) == ['asset.txt'], f"unexpected asset names: {names(r)}")
    args = ("api", f"{API}/releases/assets/{validated_id(r['assets'][0]['id'])}", "-H", "Accept: application/octet-stream")
    try:
        return gh(*args)
    except RuntimeError as error:
        # gh occasionally fails decoding the download response before returning bytes.
        # Repeat only this immutable-ID GET, never a write or a content assertion.
        if str(error) != "unexpected end of JSON input":
            raise
        print("Interrupted asset download; retrying the same ID once", file=sys.stderr)
        return gh(*args)


def expect_step(expected):
    actual = os.environ['OUTCOME']
    require(actual == expected, f"action {actual}, expected {expected}")
    print(f"{'v3.0.4 baseline' if baseline else 'candidate'}: observed {actual}, expected {expected}")


def initial():
    validate_ref(ref)
    for suffix in ('published', 'draft'):
        r = seeded(suffix)
        require(r['target_commitish'] == OLD and r['body'] == marker and r['name'] == 'Original'
                and r['prerelease'] and r['draft'] == (suffix == 'draft'), 'incorrect historical seed')
        require(bytes_of(r) == 'original bytes' if suffix == 'published' else not names(r), 'incorrect seed assets')
    for suffix in ('notes', 'finalize'):
        require(not ref_exists(tag(suffix)), 'run fixture already exists')
    expected = {(tag(s), os.environ[f'{s.upper()}_ID']) for s in ('published', 'draft')}
    require(set(matches()) == expected, 'unexpected release or orphan draft in fixture namespace')


def restricted():
    # Prove the provider actually restricts both target fields before interpreting action failures.
    for target in (OLD, RESTRICTED):
        api(f"releases/{os.environ['PUBLISHED_ID']}", 'PATCH', {'target_commitish': target}, error=403)


def historic(phase):
    expected = 'failure' if baseline or phase == 'denied' else 'success'
    expect_step(expected)
    r = seeded('draft' if phase == 'draft' else 'published')
    title = 'Requested title' if not baseline and phase in ('rename', 'denied') else 'Original'
    require(r['target_commitish'] == OLD and r['body'] == marker and r['name'] == title
            and r['prerelease'] and r['draft'] == (phase == 'draft'), 'historical metadata changed unexpectedly')
    if phase == 'draft' and baseline:
        require(not names(r), 'baseline changed draft assets')
    else:
        require(bytes_of(r) == ('original bytes' if baseline else 'new bytes'), 'unexpected historical asset bytes')


def check_notes(phase):
    r = release(os.environ['NOTES_ID'], 'notes')
    require(r['prerelease'] and not r['draft'] and r['target_commitish'] == os.environ['GITHUB_SHA']
            and bytes_of(r) == 'new bytes', 'generated-notes release identity, flags, target or asset changed')
    file = Path(os.environ['RUNNER_TEMP']) / 'qm-generated-notes.txt'
    if phase == 'create':
        body = api('releases/generate-notes', 'POST', {'tag_name': tag('notes'),
                   'previous_tag_name': tag('published'), 'target_commitish': os.environ['GITHUB_SHA']})['body']
        require(tag('published') in body and tag('notes') in body, 'notes oracle did not use explicit range')
        file.write_text(body)
    expected = file.read_text()
    if phase == 'rerun' and baseline:
        expected += '\n\n' + expected
    if phase in ('prefix', 'append'):
        expected = 'New prefix\n\n' + expected
    if phase == 'append':
        expected += '\nTail'
    require(r['body'] == expected, f"{phase}: generated notes do not exactly match expected body")
    print(f"{phase}: exact body verified for release {r['id']} ({len(expected)} characters)")


def check_lifecycle(phase):
    r = release(os.environ['FINAL_ID'], 'finalize')
    require(r['draft'] == (phase != 'publish') and r['prerelease'] == (phase != 'create')
            and r['body'] == ('First body' if phase == 'create' else 'Replacement body')
            and r['target_commitish'] == ('main' if phase == 'create' else os.environ['GITHUB_SHA']),
            f'{phase}: incorrect lifecycle metadata')
    require(bytes_of(r) == 'new bytes' if phase == 'publish' else not names(r), 'unexpected lifecycle assets')


def matches():
    allowed = [tag(s) for s in ('published', 'draft', 'notes', 'finalize')]
    expr = f'.[] | select(.tag_name as $tag | {json.dumps(allowed)} | index($tag)) | [.tag_name,.id] | @tsv'
    lines = gh('api', '--paginate', f'{API}/releases?per_page=100', '--jq', expr).splitlines()
    return [tuple(line.split('\t')) for line in lines]


def cleanup():
    # Query all states (including orphan drafts); never delete by a loose prefix.
    allowed = {tag(s): s for s in ('published', 'draft', 'notes', 'finalize')}
    rows = matches()
    for name, rid in rows:
        suffix = allowed[name]
        if suffix in ('published', 'draft'):
            require(rid == os.environ[f'{suffix.upper()}_ID'], f'unrecognized historical seed ID: {rid}')
        release(rid, suffix)
        api(f'releases/{rid}', 'DELETE')
        api(f'releases/{rid}', error=404)
    for suffix in allowed.values():
        remove(suffix, None, OLD if suffix in ('published', 'draft') else os.environ['GITHUB_SHA'])
    require(not matches(), 'release cleanup incomplete')
    require(len({name for name, _ in rows}) == len(rows), 'duplicate releases found and cleaned')
    print(f"Verified no remaining releases (including drafts) or refs: {', '.join(allowed)}")


if __name__ == '__main__':
    op = sys.argv[1]
    ref = sys.argv[2] if op == 'dispatch' else os.environ['ACTION_REF']
    seed = uuid.uuid4().hex if op == 'dispatch' else os.environ['SEED']
    require(re.fullmatch(r'[0-9a-f]{32}', seed), 'invalid fixture nonce')
    marker = f'Keep me: {seed} {ref}'
    baseline = ref == STABLE
    if op == 'dispatch':
        dispatch(ref)
    else:
        require(os.environ['GITHUB_REPOSITORY'] == REPO and os.environ['GITHUB_REF'] == 'refs/heads/main'
                and os.environ['GITHUB_EVENT_NAME'] == 'workflow_dispatch', 'requires trusted testbed main dispatch')
        if op == 'initial':
            initial()
        elif op == 'restricted':
            restricted()
        elif op == 'pin':
            head = subprocess.check_output(['git', '-C', 'candidate', 'rev-parse', 'HEAD'], text=True).strip()
            require(head == ref, f'checkout resolved to {head}, expected {ref}')
            manifest = Path('candidate/action.yml').read_text()
            require(re.search(r'''(?m)^\s*main:\s*["']?dist/index\.js["']?\s*$''', manifest), 'unexpected action entrypoint')
            for path in ('action.yml', 'dist/index.js'):
                blob = subprocess.check_output(['git', '-C', 'candidate', 'rev-parse', f'HEAD:{path}'], text=True).strip()
                actual = subprocess.check_output(['git', '-C', 'candidate', 'hash-object', path], text=True).strip()
                require(actual == blob, f'uncommitted {path}')
                print(f'{ref} {path} {blob}')
        elif op == 'historic':
            historic(sys.argv[2])
        elif op == 'notes':
            check_notes(sys.argv[2])
        elif op == 'lifecycle':
            check_lifecycle(sys.argv[2])
        elif op == 'readonly':
            expect_step('failure' if baseline else 'success')
            require(os.environ['DENIED'] == 'failure' and seeded('published')['body'] == marker,
                    'read-only explicit body change did not fail without mutation')
        elif op == 'cleanup':
            cleanup()
        else:
            raise ValueError(op)
