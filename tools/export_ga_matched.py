"""Extract public routing metrics from the pinned P159 audits and verified native archives."""

import csv
import gzip
import io
import json
import pickle
import sys
from hashlib import sha256
from math import isclose
from pathlib import Path
from zipfile import ZipFile

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
THREATS = ['none', 'stochastic', 'markov', 'adaptive', 'onlineadaptive']
MODES = {'CPursuitNeuralUCB': 'cmab', 'iCPursuitNeuralUCB': 'icmab'}
MODELS = ('GNeuralUCB', 'EXPNeuralUCB', *MODES)
PUBLIC = ROOT / 'data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz'


def pinned(path, digest):
    data = path.read_bytes()
    if sha256(data).hexdigest() != digest:
        raise ValueError(f'Mismatched file: {path.name}')
    return data


def read(package, name):
    return list(csv.DictReader(io.StringIO(package.read(name + '.csv').decode())))


def index(rows, key):
    lookup = {key(row): row for row in rows}
    assert len(lookup) == len(rows)
    return lookup


def same(left, right):
    assert isclose(float(left), float(right), rel_tol=0, abs_tol=1e-8)


class ScalarsOnly(pickle.Unpickler):
    def find_class(self, module, name):
        if module in ('numpy.core.multiarray', 'numpy._core.multiarray') and name == 'scalar':
            return np._core.multiarray.scalar
        if module == 'numpy' and name == 'dtype':
            return np.dtype
        raise ValueError((module, name))


def contributions(row, oracle, job):
    raw = pinned(Path(row['body']), row['sha256'])
    body = ScalarsOnly(io.BytesIO(gzip.decompress(raw))).load()
    result = body['result']
    details = result['model_results']
    evidence = body['selectorEvidence']
    qualification = body['qualification']
    frames = int(row['frames'])
    assert body['jobId'] == row['job_id'] == qualification['jobId']
    assert body['model'] == row['model'] == result['algorithm']
    assert body['inputSHA256'] == row['input_sha256'] == qualification['inputSHA256']
    assert evidence['mode'] == row['mode'] == details['mode'] == qualification['effectiveMode']
    assert evidence['nativeSelector'] == 'Pursuit'
    assert evidence['decisions'] == evidence['updates'] == frames == result['frames_count']
    checkpoint = body['nativeModelCheckpoint']
    assert body['pipeline'] == 'pipeline-159'
    assert all(body[name] == job[name] for name in ('execution', 'cohort', 'key', 'model', 'jobId'))
    assert checkpoint['jobId'] == job['jobId'] and checkpoint['frames'] == qualification['frames'] == frames
    assert checkpoint['runtimeVariant'] == body['variant'] == job['runtimeVariant']
    assert checkpoint['selectorCounts'] == {'decisions': frames, 'updates': frames}
    if 'native_total_reward' in row:
        same(result['final_reward'], row['native_total_reward'])
    return route_totals(result, frames, oracle)


def route_totals(result, frames, oracle):
    details = result['model_results']
    paths = np.array([selection[0] for selection in details['path_action_list']])
    rewards = np.array(details['reward_list'], dtype=float)
    assert len(paths) == len(rewards) == frames and np.all(np.isfinite(rewards))
    assert set(paths) <= set(range(4))
    assert rewards[-1] == result['final_reward'] == details['final_reward']
    shares = np.bincount(paths, minlength=4) * 100 / frames
    points = np.bincount(paths, weights=np.diff(rewards, prepend=0), minlength=4) * 100 / oracle
    same(sum(points), 100 * rewards[-1] / oracle)
    return float(rewards[-1]), [shares.tolist(), points.tolist()]


def archived_bodies(directory, bodies):
    manifests = []
    for path in directory.glob('*/MANIFEST.json'):
        raw = path.read_bytes()
        manifest = json.loads(raw)
        if manifest['schema'] == 'completed-original-pursuit-native-backup/v1':
            assert manifest['pipeline'] == '159'
            manifests.append((path.parent, sha256(raw).digest(), manifest['jobs']))
    digest = sha256(b''.join(sorted(entry[1] for entry in manifests))).hexdigest()
    assert digest == 'c8951867bf919cb084e1a5a5185d0e4589df0cc96386aee8803c682ffb241697'
    for parent, _, entries in manifests:
        for entry in entries:
            ident = entry['jobId']
            folder = parent / ident
            proof = json.loads(pinned(folder / 'COMPLETE.json', entry['completeSHA256']))
            job = json.loads(pinned(folder / 'JOB.json', entry['metadata']['JOB.json']['sha256']))
            assert proof['jobId'] == job['jobId'] == ident
            assert proof['state'] == 'CORRECTED_NATIVE_MODEL_COMPLETE' and proof['originalResultsPreserved']
            assert proof['model'] == job['model'] and proof['mode'] == MODES[job['model']]
            assert proof['selectorDecisions'] == proof['selectorUpdates'] == proof['frames']
            assert proof['sourceInputSHA256'] == job['inputSHA256'] == job['sourceSHA256']
            assert proof['resultSHA256'] == entry['resultSHA256']
            if ident in bodies:
                assert bodies[ident]['evidence'] == 'retry' or bodies[ident]['sha256'] == entry['resultSHA256']
                continue
            bodies[ident] = dict(job_id=ident, model=job['model'], frames=proof['frames'],
                mode=proof['mode'], input_sha256=job['sourceSHA256'], sha256=entry['resultSHA256'],
                body=folder / 'CORRECTED-RESULT.pkl.gz')


def verified_pairs(root, bodies, controls, excluded):
    inventory = json.loads((root / 'HYBRID-SOURCE-INVENTORY.json').read_bytes())['cohorts']
    with (root / 'LEGACY-PURSUIT-QUALITY-FLAGS.csv').open() as stream:
        flags = index([item for item in csv.DictReader(stream) if item['pipeline'] == '159'],
                      lambda item: (item['cohort'], item['key'], item['model']))
    pairs = {}
    for ident, row in bodies.items():
        assert ident not in excluded
        job = json.loads((root / 'jobs' / ident / 'JOB.json').read_bytes())
        assert job['pipeline'] == '159' and job['execution'] == 'p159-from-p155-34fa18cab8194b50'
        cohort, case, name = job['cohort'], job['key'], job['model']
        flag = flags[cohort, case, name]
        original = inventory[cohort]['document']['experiments'][case]
        assert original['modelResults']['iCEpochGreedyNeuralUCB']['stateSha256'] == original['state']['sha256']
        assert original['state']['sha256'] == flag['sourceInputSHA256'] == job['sourceSHA256'] == row['input_sha256']
        assert flag['actualMode'] == 'neural' and flag['intendedMode'] == MODES[name] == row['mode']
        allocator, threat, run = case.split('/')
        setting = (allocator, 'Tb' if cohort.endswith('Tb') else 'T',
                   float(cohort[1:cohort.index('T')]), THREATS.index(threat), int(run))
        assert int(row['frames']) == 2000 * (int(run) + 1)
        oracle = controls[setting]['Oracle']
        reward, paths = contributions(row, oracle, job)
        pair = pairs.setdefault(setting, {})
        assert name not in pair
        pair[name] = (100 * reward / oracle, ident, job['sourceSHA256'], paths, job['runtimeVariant'])
    return {setting: pair for setting, pair in pairs.items() if set(pair) == set(MODES)}


def key(row):
    return (row['allocator'], row['cap_type'], float(row['scale']),
            THREATS.index(row['scenario']), int(row['exp']))


def recording(root):
    if not __debug__:
        raise RuntimeError('Validation requires Python assertions')
    base = root / 'scientific-validation' / 'VERIFIED.json'
    accepted = json.loads(base.read_bytes())['accepted']
    retained = root / 'retained-accepted-results'
    pins = {
        'CPursuitNeuralUCB': 'd44aa4d7708208414e10a6aeebf12285070eb7ab8d4067e9013ed33aa5ba75e4',
        'iCPursuitNeuralUCB': '9668afedce0beff72bf012329f6b39ea830afcd16fa84effd8ed82d97785552c'
    }
    summaries = {}
    inputs = set()
    for ident, proof in accepted.items():
        if proof['cohort'] != 'S1T' or proof['key'] != 'Default/adaptive/4':
            continue
        name = proof['model']
        assert name not in summaries and proof['resultSHA256'] == pins[name]
        assert proof['allRewardsIndependentlyReplayed'] and proof['savedResultExactlyMatchesNativeLearner']
        assert proof['nativePursuitClassVerified'] and proof['originalCausalMaskEqualsSavedNativeMask']
        inputs.add((proof['inputSHA256'], proof['availability']['sha256']))
        raw = pinned(retained / (ident + '-result.pkl.gz'), pins[name])
        body = ScalarsOnly(io.BytesIO(gzip.decompress(raw))).load()
        assert body['pipeline'] == 'pipeline-165' and body['model'] == name and body['jobId'] == ident
        assert body['inputSHA256'] == proof['inputSHA256'] and body['key'] == proof['key']
        assert body['cohort'] == proof['cohort'] and proof['mode'] == MODES[name]
        assert body['selectorEvidence'] == dict(nativeSelector='Pursuit', decisions=10000, updates=10000, mode=MODES[name])
        trace = body['result']['model_results']
        paths = np.asarray([step[0] for step in trace['path_action_list']])
        rewards = np.asarray(trace['reward_list'], dtype=float)
        assert len(paths) == len(rewards) == 10000 and np.all(np.isfinite(rewards))
        assert rewards[-1] == trace['final_reward'] and trace['mode'] == MODES[name]
        route_count = len(json.loads((ROOT / 'data/latest-findings.json').read_bytes())['native']['network']['routes'])
        assert set(paths) <= set(range(route_count))
        summaries[name] = [[int(paths[stop-1]), float(rewards[stop-1]),
                            np.bincount(paths[:stop], minlength=route_count).tolist()]
                           for stop in range(100, 10001, 100)]
    assert len(inputs) == 1 and summaries.keys() == pins.keys()
    output = ROOT / 'data/ga-replay.json'
    output.write_text(json.dumps(summaries, sort_keys=True, separators=(',', ':'), allow_nan=False) + '\n')
    print('P165 playback:', sha256(output.read_bytes()).hexdigest())


def export(folder, root, directory):
    if not __debug__:
        raise RuntimeError('Validation requires Python assertions')
    source = ZipFile(io.BytesIO(pinned(folder / '64d99fd.zip',
        '69be6dbc81f82288c28c7c87782aec450f6070a5feb282237b87b861d9a7502e')))
    release = ZipFile(io.BytesIO(pinned(folder / '08025de.zip',
        'b2da794f3cad3da76f13ce8c8e4f6b2eb476522a554ab4e4dc484de2096c50b2')))
    audit = index(read(source, 'suite-match-audit'), lambda row: (key(row), row['runs'], row['model']))
    receipts = index(read(source, 'checkpoints'), lambda row: row['job_id'])
    bodies = index(read(release, 'verified-merged'), lambda row: row['job_id'])
    excluded = {row['original_gap'] for row in read(source, 'checkpoint-237-versioned-only')}
    assert len(excluded) == 6 and len(bodies) == 516
    controls = {}
    for line in gzip.decompress(pinned(PUBLIC,
            '647338b933ebcd27f0fddef7c373163b00912b792e9d47726031534521a1a55d')).splitlines():
        record = json.loads(line)
        dim = record['dimensions']
        if dim['policy'] not in (*MODELS[:2], 'Oracle', 'iCEpochGreedyNeuralUCB'):
            continue
        setting = (dim['allocator'], dim['replay'], dim['capacity'],
                   THREATS.index(dim['threat']), int(dim['run']))
        assert dim['policy'] not in controls.setdefault(setting, {})
        assert dim['horizon'] == 2000 * (setting[4] + 1)
        controls[setting][dim['policy']] = record['outcome']['reward']
    assert len(controls) == 1200
    assert all(len(cell) == 4 and cell['Oracle'] > 0 and np.all(np.isfinite(list(cell.values())))
               for cell in controls.values())
    groups = {}
    for row in read(release, 'reassessment/matched-rows'):
        setting = key(row)
        allocator, replay, scale, rule, position = setting
        suite = row['runs']
        assert suite in ('3', '5') and 1 <= position <= int(suite)
        assert int(row['frames']) == 2000 * (position + 1)
        model = row['model']
        match = audit[setting, suite, model]
        assert match['exact'] == 'True' and match['frames'] == row['frames']
        oracle = float(row['oracle'])
        assert oracle > 0
        same(oracle, match['oracle'])
        same(oracle, controls[setting]['Oracle'])
        job = row['p159_assignment']
        if job:
            assert job not in excluded and job == match['p159_assignment']
            receipt = receipts[job]
            name = receipt['model']
            assert name.upper() == model and receipt['cohort'] == f'S{scale:g}{replay}'
            assert receipt['case'] == f'{allocator}/{THREATS[rule]}/{position}'
            assert receipt['source_sha256'] == row['source_sha256']
            if receipt['mode']:
                assert receipt['mode'] == MODES[name] and receipt['result_sha256'] == row['sha256']
                reward = float(receipt['reward'])
            else:
                reward = float(bodies[job]['native_total_reward'])
            if job in bodies:
                body = bodies[job]
                assert body['model'] == name and body['mode'] == MODES[name]
                assert body['input_sha256'] == row['source_sha256'] and body['frames'] == row['frames']
                assert body['sha256'] == row['sha256']
                same(reward, body['native_total_reward'])
        else:
            name = next(policy for policy in MODELS[:2] if policy.upper() == model)
            reward = float(match['original_reward'])
            same(reward, controls[setting][name])
        score = 100 * reward / oracle
        same(score, row['score'])
        group = groups.setdefault(setting, {}).setdefault(suite, {})
        assert name not in group
        group[name] = (score, job, row['source_sha256'])
    assert len(groups) == 491
    archived_bodies(directory, bodies)
    assert len(bodies) == 1462
    native = verified_pairs(root, bodies, controls, excluded)
    for setting, pair in native.items():
        assert len({(value[2], value[4]) for value in pair.values()}) == 1
        if setting[4] <= 5:
            for name in MODES:
                old = groups[setting]['5'][name]
                same(old[0], pair[name][0])
                assert old[1:] == pair[name][1:3]
        else:
            groups[setting] = {'extended': pair}
    result = []
    for setting, suites in sorted(groups.items()):
        group = suites.get('5', suites.get('extended'))
        assert set(group) == (set(MODELS) if setting[4] <= 5 else set(MODES))
        if '3' in suites:
            assert suites['3'] == group
        pair = [group[name] for name in MODES]
        assert pair[0][2] and pair[0][2] == pair[1][2]
        paths = [native[setting][name][3] for name in MODES] if setting in native else None
        result.append([*setting, pair[0][0], pair[1][0], '3' in suites, paths])
    assert len(result) == 620 and len(native) == 552
    assert sum(row[7] for row in result) == 143
    for count in (3, 5, 8, 10):
        selection = [row for row in result if row[4] <= count]
        print(count, len(selection), sum(bool(row[8]) for row in selection))
    output = ROOT / 'data/ga-matched.json'
    output.write_text(json.dumps(result, separators=(',', ':'), allow_nan=False) + '\n')
    print('Verified', len(bodies), 'unique native bodies:', sha256(output.read_bytes()).hexdigest())


if __name__ == '__main__':
    if sys.argv[1] == 'recording':
        recording(Path(sys.argv[2]))
    else:
        export(*map(Path, sys.argv[1:]))
