"""Summarize every five-round cell, including failed and non-equivalent trials."""
import csv
import json
from pathlib import Path
from statistics import median
import sys


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def summarize(rows):
    builds, cells = {}, {}
    for row in rows:
        name, mode = row['name'], row['mode']
        require(row['bundle'] == builds.setdefault(mode, row['bundle']), 'mixed bundles')
        require(row['openAtExit'] == 0 and not row['signal'] and not row['rerun'], 'invalid run')
        require(row['code'] in (0, 1), 'unexpected process status')
        if row['code']:
            require(row['capacity'] or row['emfile'] or row['socketEmfile'], 'unexplained failure')
        else:
            require(row['downloaded'] == row['count'] and not row['missing'] and not row['temporary'], 'invalid final inventory')
        samples = cells.setdefault(name, {}).setdefault(mode, [])
        require(row['round'] == len(samples) + 1, 'missing or repeated round')
        samples.append(row)
    expected = {f'{kind}-{n}' for n in (24, 105, 500, 1000) for kind in ('create','replace','identical','mixed')}
    expected.update(['latency-105','constrained-105','large-24','mixed-large-24','ordered-24','overwrite-disabled'])
    require(set(cells) == expected, 'missing or unexpected workload')
    for name, cell in cells.items():
        modes = {'stable', 'frozen', 'stage', 'backup', 'swap', 'adaptive'}
        if 'pipeline' in builds:
            modes.add('pipeline')
        if name.startswith('identical-'):
            modes.add('skip')
        require(set(cell) == modes and all(len(batch) == 5 for batch in cell.values()), 'incomplete comparison')
        base = cell['stable']
        for mode, batch in cell.items():
            paired = list(zip(base, batch))
            def peak(key):
                return max(r[key] for r in batch)
            def med(key):
                return median(r[key] for r in batch)
            result = dict(workload=name, mode=mode, completed=sum(r['code'] == 0 for r in batch),
                          wall_ms=round(med('wallMs'), 2), mad_ms=round(median(abs(r['wallMs']-med('wallMs')) for r in batch), 2),
                          cpu_ms=round(med('cpuMs'), 2), rss_mib=round(peak('peakRssKiB') / 1024, 2),
                          files=peak('peakOpenFiles'), http=peak('peakActive'), calls=med('requests'),
                          exposed=peak('peakExposed'), missing=peak('peakMissing'), gone=peak('peakGone'),
                          temps=peak('peakTemps'), delta_pct=None, allowance_pct=None)
            flags = []
            if peak('code'):
                flags.append('capacity' if peak('capacity') else 'EMFILE')
            if any(r.get('contractViolation') for r in batch):
                flags.append('old IDs')
            if not flags and any(r['code'] for r in base):
                flags.append('no complete baseline')
            if not flags:
                center = median(r['wallMs'] for r in base)
                limit = min(0.1, 2 * median(abs(r['wallMs'] - center) for r in base) / center)
                delta = median(b['wallMs']/a['wallMs'] for a,b in paired)-1
                result.update(delta_pct=round(delta*100, 2), allowance_pct=round(limit*100, 2))
                if delta > limit:
                    flags.append('time')
                if any(b['requests'] > a['requests'] for a,b in paired):
                    flags.append('calls')
                if any(b['peakRssKiB'] > a['peakRssKiB'] + max(16384, .1*a['peakRssKiB']) for a,b in paired):
                    flags.append('RSS')
            if peak('peakExposed') > 8 or peak('peakGone') > 8:
                flags.append('exposure')
            if peak('peakOpenFiles') > 8:
                flags.append('handles')
            if peak('peakTemps'):
                flags.append('visible temporary')
            yield dict(**result, flags='; '.join(flags))


if __name__ == '__main__':
    results = list(summarize(json.loads(line) for line in Path(sys.argv[1]).read_text().splitlines()))
    writer = csv.DictWriter(sys.stdout, fieldnames=results[0].keys(), lineterminator='\n')
    writer.writeheader()
    writer.writerows(results)
