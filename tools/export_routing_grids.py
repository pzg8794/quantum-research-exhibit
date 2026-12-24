"""Derive only the per-frame routing scores of the published QBGP and QuARC grids."""

import csv
import io
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

from export_ga_matched import ROOT, pinned


def export(qbgp, quarc):
    if not __debug__:
        raise RuntimeError('Run with validation enabled')
    grids = json.loads(pinned(ROOT / 'data/corrected-grids.json',
        'bb88db32099577bf7982a1dbdfcd4ea573412b71ce3437fae36a69d197ad2f3c'))
    order = grids['165']['order']
    cells = {'166': defaultdict(dict), '167': defaultdict(dict)}
    dataset = pinned(qbgp, 'ee987abe952a280ab57a4c09ec6f12a62f6544b00bc3bb4c9315cea3958924af')
    for record in csv.DictReader(io.StringIO(dataset.decode())):
        assert record['revision'] == grids['166']['revision']
        assert record['dataset_id'] == 'Pipeline_166:p166-paper-4000-2000-10-paper7-t-corrected-pursuit'
        method, replay = record['allocator'], record['T_or_Tb']
        position = int(record['position'])
        frames = int(record['frames'])
        model = record['model']
        cell = cells['166'][method, replay, float(record['capacity']), record['threat'], position]
        assert frames == 2000 * (position + 1) and model not in cell
        cell[model] = float(record['native_total_reward']) / frames
        oracle = float(record['matched_oracle_reward']) / frames
        assert cell.setdefault('reference', oracle) == oracle
    for cell in cells['166'].values():
        assert cell.pop('reference') == cell['Oracle']
    assert grids['167']['revision'] == 'sha256:b2e57f4dced94ef72ca2b28148e3395d530691e5507348c44de0efe537946c2b'
    for record in json.loads(pinned(quarc, '9b87c7d87955175e46bf73e3121c299c89a48997bd1eb41ef60b4769afeea924')):
        method, rule, position = record['key'].split('/')
        scale, replay = re.fullmatch(r'S(1|1\.5|2)(Tb?)', record['cohort']).groups()
        cell = cells['167'][method, replay, float(scale), rule, int(position)]
        model = record['model']
        assert model not in cell and record['frames'] == 2000 * (int(position) + 1)
        cell[model] = record['reward'] / record['frames']
    keys = {tuple(row[:5]) for row in grids['165']['rates']}
    for grid in cells.values():
        assert set(grid) == keys and len(keys) == 1200
        assert all(set(row) == set(order) and row['Oracle'] > 0 for row in grid.values())
    return {identifier: [[*key, [cell[model] for model in order]] for key, cell in sorted(grid.items())]
            for identifier, grid in cells.items()}


if __name__ == '__main__':
    print(json.dumps(export(Path(sys.argv[1]), Path(sys.argv[2])), separators=(',', ':'), allow_nan=False))
