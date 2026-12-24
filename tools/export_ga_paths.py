"""Reconcile P159 control-path summaries and additional P159 outputs offline."""

import json
import sys
from collections import defaultdict
from pathlib import Path

from export_ga_extension import MODES, POLICIES, contributions, pinned, references, setting


def pairs(directory, inventory, controls, jobs, digest, expected):
    receipts = json.loads(pinned(directory / 'verified.json', digest))
    matches = defaultdict(dict)
    for ident, entry in receipts.items():
        proof = entry['proof']
        cohort, case = entry['cohort'], entry['case']
        key = setting(cohort, case)
        model = proof['model']
        job = json.loads((jobs / ident / 'JOB.json').read_bytes())
        source = inventory[cohort]['document']['experiments'][case]['state']['sha256']
        assert job['key'] == case and job['cohort'] == cohort and job['model'] == model
        assert proof['sourceInputSHA256'] == job['inputSHA256'] == job['sourceSHA256'] == source
        assert proof['jobId'] == job['jobId'] == ident and proof['mode'] == MODES[model]
        assert proof['state'] == 'CORRECTED_NATIVE_MODEL_COMPLETE' and proof['originalResultsPreserved']
        assert proof['selectorDecisions'] == proof['selectorUpdates'] == proof['frames'] == 2000 * (key[-1] + 1)
        body = Path(entry['body']) if 'body' in entry else directory / ident
        assert proof['resultBytes'] == body.stat().st_size
        row = dict(job_id=ident, model=model, frames=proof['frames'], mode=proof['mode'],
                   input_sha256=source, sha256=proof['resultSHA256'], body=body)
        assert model not in matches[key]
        matches[key][model] = contributions(row, controls[key]['Oracle'], job)
    assert len(matches) == expected and len(receipts) == 2 * expected
    for key, results in sorted(matches.items()):
        assert set(results) == set(MODES)
        yield [*key, *[100 * results[name][0] / controls[key]['Oracle'] for name in MODES],
               False, [results[name][1] for name in MODES]]


def summaries(directory, inventory, controls, expected):
    rows = []
    for cohort, member in inventory.items():
        for case, spec in member['document']['experiments'].items():
            key = setting(cohort, case)
            state = spec['state']
            filename = directory / state['sha256']
            if not filename.is_file():
                continue
            record = json.loads(filename.read_bytes())
            assert record['state'] == state['sha256'] and tuple(record['key']) == key
            assert record['source'] == state.get('reconstructedFrom', state['sha256'])
            epoch = spec['modelResults'][POLICIES[4]]
            assert record['epoch'] == epoch['sha256'] and epoch['stateSha256'] == record['state']
            for model, (shares, points) in zip((*POLICIES[:2], POLICIES[4]), record['controls'], strict=True):
                assert len(shares) == len(points) == 4 and min(shares) >= 0
                assert abs(sum(shares) - 100) < 1e-8
                assert abs(sum(points) - 100 * controls[key][model] / controls[key]['Oracle']) < 1e-8
            rows.append([*key, *[[[round(value, 9) for value in values] for values in route]
                                 for route in record['controls']]])
    assert len(rows) == expected
    return sorted(rows)


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Enable assertions')
    root, directory, additional = map(Path, sys.argv[1:])
    inventory = json.loads(pinned(root / 'HYBRID-SOURCE-INVENTORY.json',
        'a6ecd415fc482cf15fbf00b250db8039388faf6aef70658874f148508bf692ae'))['cohorts']
    controls = references()
    data = dict(pairs=[], controls=[])
    for folder, digest, pair_count, path_count in (
        (directory, '89c895795ed96fd5ee80233a656517b7f0c1dbb496f703fbcd2ea23617815d45', 12, 896),
        (additional, '9780e5a7b4e4f9738913cff568ec6cbf24cdfdd5d6b90460e9d7f954d2f54ef2', 9, 9),
    ):
        data['pairs'].extend(pairs(folder, inventory, controls, root / 'jobs', digest, pair_count))
        data['controls'].extend(summaries(folder / 'routes', inventory, controls, path_count))
    for rows in data.values():
        assert len(rows) == len({tuple(row[:5]) for row in rows})
    print(json.dumps(data, separators=(',', ':'), allow_nan=False))
