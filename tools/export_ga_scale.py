"""Check the published ten-route controls and export only grouped routing means."""

import csv
import gzip
import io
import json
import sys
from pathlib import Path
from statistics import fmean

from build_family_checkpoints import CHECKPOINTS, roster_cells
from export_ga_matched import THREATS, pinned

PINS = {
    '172': ('d71709cf9c6dc2c3', '441a01532c00fefb485279df50b31145325c10a2ec2ac9f211f8804fedeb59c8'),
    '173': ('3443bc9142523840', 'c8b15454450dc1268bac1d8931e42708d25265a34dfcfb716b70cb19d0f5b771')
}
CONTROLS = ('GNeuralUCB', 'EXPNeuralUCB', 'iCEpochGreedyNeuralUCB')


def summarize(path, identifier, ledger):
    prefix, checksum = PINS[identifier]
    prepared = json.loads(gzip.decompress(pinned(path, checksum)))
    assert prepared['revision'].startswith('sha256:' + prefix)
    cells, models = roster_cells(prepared, 1200)
    assert set(CONTROLS) <= models
    expected = {row['model']: float(row['meanPerConditionOracleAttainmentPercent'])
                for row in ledger if row['revision'] == prepared['revision'] and row['conditions'] == '1200'}
    result = {}
    for count in CHECKPOINTS:
        result[count] = {}
        for replay in ('all', 'T', 'Tb'):
            scores = []
            for rule in (None, *THREATS):
                rows = [row for (_, base, _, threat, run), row in cells.items()
                        if run <= count and (rule is None or threat == rule)
                        and (replay == 'all' or base == (replay == 'Tb'))]
                assert len(rows) == count * (120 if replay == 'all' else 60) // (5 if rule else 1)
                means = [fmean(100 * row[name] / row['Oracle'] for row in rows) for name in CONTROLS]
                if len(rows) == 1200:
                    for name, observed in zip(CONTROLS, means):
                        assert abs(expected[name] - observed) < 1e-9
                scores.append(means)
            result[count][replay] = scores
    return result


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Enable assertions')
    ledger = list(csv.DictReader(io.StringIO(pinned(Path(sys.argv[1]),
        'b9a8f0c882596223f707057a8681c95a7e170a3bdf812d57cc1727763e5dc2c8').decode())))
    result = {identifier: summarize(Path(path), identifier, ledger)
              for identifier, path in zip(PINS, sys.argv[2:], strict=True)}
    print(json.dumps(result, separators=(',', ':'), allow_nan=False))
