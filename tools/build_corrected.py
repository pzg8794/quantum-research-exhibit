"""Build exhibit statistics from private, checksum-pinned capstone inputs.

Pass a folder with 165.gz, 166.gz and 167.gz and the capstone review directory.
Only derived statistics are exported. Run with assertions enabled.
"""
import gzip
import hashlib
import json
import sys
from pathlib import Path
from statistics import fmean

from build_family_checkpoints import CHECKPOINTS, ROOT, roster_cells
from build_m4_checkpoints import classify, score


def build(folder, review):
    """Check every roster and reconcile endpoints with the paper before writing."""
    if not __debug__:
        raise RuntimeError("Enable assertions")
    pins = json.loads((review / 'inputs.json').read_text())['products']
    ledger = json.loads((review / 'ledger.json').read_text())
    archive = json.loads((ROOT / 'data/mediation-results.json').read_text())
    threats = archive['threats']
    result = {}
    for pipeline in (165, 166, 167):
        key = f'{pipeline}-new'
        raw = (folder / f'{pipeline}.gz').read_bytes()
        assert hashlib.sha256(raw).hexdigest() == pins[key]['sha256']
        prepared = json.loads(gzip.decompress(raw))
        cells, models = roster_cells(prepared, 1200)
        assert len(models) == 5
        modes = {m['context']['base_capacity']: name.split('-')[1]
                 for name, m in prepared['members'].items()}
        assert set(modes.values()) == {'T', 'Tb'}
        product = result[pipeline] = {'revision': pins[key]['revision']}
        if pipeline == 165:
            # Use the same derived measures and matched keys as the threat explorer.
            product['rates'] = [[a, modes[b], scale, t, j,
                                 [r[m] / (2000 * (j + 1)) for m in sorted(r)]]
                                for (a, b, scale, t, j), r in sorted(cells.items())]
            product['order'] = sorted(next(iter(cells.values())))
        for k in CHECKPOINTS:
            product[k] = {}
            for mode in ('T', 'Tb', 'all'):
                subset = {c: r for c, r in cells.items()
                          if c[-1] <= k and (mode == 'all' or modes[c[1]] == mode)}
                assert len(subset) == (120 if mode == 'all' else 60) * k
                stats = {}
                for m in sorted(models):
                    row = score(subset, dict.fromkeys(threats, m), threats)
                    stats[m] = [row[f] for f in ('oracleGapReduction', 'threatJain', 'rewardPerFrame')]
                    means = [fmean(100*r[m]/r['Oracle'] for c, r in subset.items()
                                   if c[-2] == t) for t in threats]
                    stats[m].append(means)
                    if k == 10:
                        assert all(abs(x-y)<1e-9 for x,y in zip(means,ledger[key][mode][m][3],strict=True))
                        assert all(abs(x-y) < 1e-9 for x, y in zip(stats[m][:3], ledger[key][mode][m]))
                study = classify(dict(archive['retrospective'][0], pipeline=pipeline), subset, threats)
                product[k][mode] = dict(models=stats, study=study)
                if k == 10:
                    targets, count, best = ledger[key][mode+'Mix']
                    assert count == study['qualifiedMixed']
                    for i, metric in enumerate(('oracleGapReduction', 'threatJain')):
                        assert abs(study['jointObjective'][metric]-targets[i]) < 1e-9
                        if best:
                            assert abs(study['selection'][metric]-best[1][i]) < 1e-9
                    if best:
                        assert ''.join(str(int('Epoch' in study['selection']['choice'][t]))
                                       for t in threats) == best[0]
                    print(pipeline, mode, max(stats, key=lambda m: stats[m][0]), count, best)
    (ROOT / 'data/corrected-grids.json').write_text(json.dumps(result, separators=(',', ':'), allow_nan=False)+'\n')


if __name__ == '__main__':
    build(*map(Path, sys.argv[1:]))
