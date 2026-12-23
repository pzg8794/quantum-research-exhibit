"""Verify additional P159 matches locally. Only numerical summaries leave the private workspace."""

import csv
import gzip
import io
import json
import sys
from collections import defaultdict
from hashlib import sha256
from pathlib import Path

from export_ga_matched import MODES, MODELS, PUBLIC, ROOT, THREATS, ScalarsOnly, contributions, pinned, route_totals

POLICIES = (*MODELS, 'iCEpochGreedyNeuralUCB')


class InertReference:
    def __new__(cls, *args, **kwargs):
        return object.__new__(cls)

    def __setstate__(self, state):
        pass


class RecordedResults(ScalarsOnly):
    def find_class(self, module, name):
        try:
            return super().find_class(module, name)
        except ValueError:
            return InertReference


def setting(cohort, case):
    allocator, threat, position = case.split('/')
    scale, suffix = cohort[1:].split('T')
    return allocator, 'T' + suffix, float(scale), THREATS.index(threat), int(position)


def references():
    rows = defaultdict(dict)
    for line in gzip.decompress(pinned(PUBLIC,
            '647338b933ebcd27f0fddef7c373163b00912b792e9d47726031534521a1a55d')).splitlines():
        record = json.loads(line)
        dim = record['dimensions']
        key = dim['allocator'], dim['replay'], dim['capacity'], THREATS.index(dim['threat']), int(dim['run'])
        assert dim['policy'] not in rows[key] and dim['horizon'] == 2000 * (key[-1] + 1)
        rows[key][dim['policy']] = record['outcome']['reward']
    assert len(rows) == 1200 and all(set(row) == {'Oracle', *POLICIES} and row['Oracle'] > 0 for row in rows.values())
    return rows


def original(directory, spec, key, control):
    digest = spec['state']['sha256']
    assert spec['state']['reconstructedFrom'] == spec['recoveredState']['sha256']
    raw = pinned(directory / 'original' / digest, digest)
    state = RecordedResults(io.BytesIO(raw)).load()
    frames = 2000 * (key[-1] + 1)
    assert state['is_complete'] and state['frames_count'] == frames
    assert state['id'] == key[-1] and state['allocator_id'] == key[0]
    assert state['reconstruction']['source'] == spec['state']['reconstructedFrom']
    assert set(state['results']) == {'Oracle', *MODELS}
    pair = {}
    for name, result in state['results'].items():
        details = result['model_results']
        assert name == result['algorithm'] and result['frames_count'] == frames
        assert result['final_reward'] == control[name] == details['reward_list'][-1]
        assert len(details['reward_list']) == frames
        if name in MODES:
            assert details['mode'] == MODES[name]
            pair[name] = route_totals(result, frames, control['Oracle'])
    return pair


def recover(root, directory, controls):
    inventory = json.loads(pinned(root / 'HYBRID-SOURCE-INVENTORY.json',
        'a6ecd415fc482cf15fbf00b250db8039388faf6aef70658874f148508bf692ae'))['cohorts']
    flags = csv.DictReader(io.StringIO(pinned(root / 'LEGACY-PURSUIT-QUALITY-FLAGS.csv',
        '48dfba926ef6195c2e59dc34980cc5a3cfe231565cdc4d2b1a1e76cf54c3b359').decode()))
    flagged = {(item['cohort'], item['key'], item['model']): item for item in flags if item['pipeline'] == '159'}
    assert len(flagged) == 2188
    status = json.loads(pinned(root / 'STATUS.json',
        'c3646eeca9bbebd872bb8ea9d25b4f3fac77efebbef7c904239de1a163092a1e'))
    receipts = {entry['jobId']: entry['complete'] for entry in status['retainedCompletedResults']}
    results = defaultdict(dict)
    originals = set()
    for cohort, member in inventory.items():
        for case, spec in member['document']['experiments'].items():
            key = setting(cohort, case)
            assert spec['modelResults'][POLICIES[-1]]['stateSha256'] == spec['state']['sha256']
            modes = [name for name in MODES if (cohort, case, name) in flagged]
            if not modes:
                results[key] = original(directory, spec, key, controls[key])
                originals.add(key)
            else:
                assert len(modes) == 2
    assert len(originals) == 106
    for path in sorted((directory / 'bodies').iterdir()):
        ident = path.name
        job = json.loads((root / 'jobs' / ident / 'JOB.json').read_bytes())
        name, cohort, case = job['model'], job['cohort'], job['key']
        key = setting(cohort, case)
        flag = flagged[cohort, case, name]
        assert flag['actualMode'] == 'neural' and flag['intendedMode'] == MODES[name]
        assert job['jobId'] == ident and name not in results[key] and key[-1] > 5
        proof = receipts.get(ident) or json.loads((directory / f'proof-{ident}.json').read_bytes())
        assert proof['jobId'] == ident and proof['model'] == name and proof['mode'] == MODES[name]
        assert proof['originalResultsPreserved'] and proof['state'] == 'CORRECTED_NATIVE_MODEL_COMPLETE'
        assert proof['selectorDecisions'] == proof['selectorUpdates'] == proof['frames'] == 2000 * (key[-1] + 1)
        assert proof['resultBytes'] == path.stat().st_size
        source = inventory[cohort]['document']['experiments'][case]['state']['sha256']
        assert proof['sourceInputSHA256'] == job['sourceSHA256'] == job['inputSHA256'] == source == flag['sourceInputSHA256']
        row = dict(job_id=ident, model=name, mode=proof['mode'], frames=proof['frames'],
                   input_sha256=source, sha256=proof['resultSHA256'], body=path)
        results[key][name] = contributions(row, controls[key]['Oracle'], job)
    return results, originals


def repairs(root, directory):
    dataset = json.loads(pinned(directory / 'repair.json',
        '81ff495e55d85c069b51f1c4ac845b8534d8a4aec5c9aefdd154c96e5f002509'))
    assert dataset['revision'] == 'sha256:4cbba83ef33e188422645cc31029880fb2f5ade5f6d1e900de9889cba3aadadf'
    assert dataset['definition']['executionId'] == 'p159-hybrid-matched-controls-20261212'
    assert len(dataset['records']) == 18
    rows = defaultdict(dict)
    for record in dataset['records'].values():
        dim = record['dimensions']
        position = int(dim['experiment'])
        assert record['memberId'] == f'S2Tb-Dynamic-adaptive-original-case-{position}'
        assert dim['allocator'] == 'Dynamic' and dim['threat'] == 'adaptive'
        rows[position][dim['model']] = record['outcome']['outcomes']['reward']
    assert set(rows) == {2, 4, 5}
    output = []
    for position, row in sorted(rows.items()):
        proof = json.loads((root / f'P159-VERSIONED-CASE-{position}-DURABLE.json').read_bytes())
        assert proof['allSixExactRewardReplay'] and proof['noHistoricalRecoveryClaim']
        assert proof['scope'] == {'cohort': 'S2Tb', 'key': f'Dynamic/adaptive/{position}'}
        assert set(row) == {'Oracle', *POLICIES} and row['Oracle'] > 0
        for name, value in row.items():
            assert proof['results'][name]['final_reward'] == value
        for name, mode in MODES.items():
            receipt = proof['completions'][name]
            assert receipt['mode'] == mode and receipt['selectorDecisions'] == receipt['selectorUpdates'] == proof['frames']
        output.append([position, row['Oracle'], *[100 * row[name] / row['Oracle'] for name in POLICIES]])
    return output


def export(root, directory):
    if not __debug__:
        raise RuntimeError('Validation requires Python assertions')
    controls = references()
    results, originals = recover(root, directory, controls)
    prior = json.loads(pinned(ROOT / 'data/ga-matched.json',
        '10bf295d40ff6feb82f58200bfaff0c661b09c701d89674ea4d20e2d2dae564f'))
    occupied = {tuple(row[:5]) for row in prior}
    assert len(occupied) == 620 and not occupied.intersection(results)
    dataset = dict(original=[], recovered=[], singles=[], repairs=repairs(root, directory))
    for key, pair in sorted(results.items()):
        oracle = controls[key]['Oracle']
        if len(pair) == 1:
            name, (reward, _) = next(iter(pair.items()))
            dataset['singles'].append([*key, POLICIES.index(name), 100 * reward / oracle])
            continue
        assert set(pair) == set(MODES)
        scores = [100 * pair[name][0] / oracle for name in MODES]
        output = dataset['original' if key in originals else 'recovered']
        output.append([*key, *scores, False, [pair[name][1] for name in MODES]])
    excluded = {('Dynamic', 'Tb', 2, 3, row[0]) for row in dataset['repairs']}
    assert not excluded.intersection(occupied.union(results))
    assert len(occupied.union(results, excluded)) <= len(controls)
    data = (json.dumps(dataset, allow_nan=False, separators=(',', ':')) + '\n').encode()
    print({label: len(rows) for label, rows in dataset.items()}, sha256(data).hexdigest())
    (directory / 'ga-extension.json').write_bytes(data)


if __name__ == '__main__':
    export(Path(sys.argv[1]), Path(sys.argv[2]))
