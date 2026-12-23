"""Extract public routing metrics from the two independently pinned P159 audit packages."""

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


def contributions(row, oracle):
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
    paths = np.array([selection[0] for selection in details['path_action_list']])
    rewards = np.array(details['reward_list'], dtype=float)
    assert len(paths) == len(rewards) == frames and np.all(np.isfinite(rewards))
    assert set(paths) <= set(range(4))
    assert rewards[-1] == result['final_reward'] == float(row['native_total_reward'])
    shares = np.bincount(paths, minlength=4) * 100 / frames
    points = np.bincount(paths, weights=np.diff(rewards, prepend=0), minlength=4) * 100 / oracle
    same(sum(points), 100 * rewards[-1] / oracle)
    return [shares.tolist(), points.tolist()]


def key(row):
    return (row['allocator'], row['cap_type'], float(row['scale']),
            THREATS.index(row['scenario']), int(row['exp']))


def export(folder):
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
        if dim['policy'] not in (*MODELS[:2], 'Oracle'):
            continue
        setting = (dim['allocator'], dim['replay'], dim['capacity'],
                   THREATS.index(dim['threat']), int(dim['run']))
        assert dim['policy'] not in controls.setdefault(setting, {})
        assert dim['horizon'] == 2000 * (setting[4] + 1)
        controls[setting][dim['policy']] = record['outcome']['reward']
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
    result = []
    for setting, suites in sorted(groups.items()):
        group = suites['5']
        assert set(group) == set(MODELS)
        if '3' in suites:
            assert suites['3'] == group
        pair = [group[name] for name in MODES]
        assert pair[0][2] and pair[0][2] == pair[1][2]
        paths = None
        if all(job in bodies for _, job, _ in pair):
            paths = [contributions(bodies[job], controls[setting]['Oracle']) for _, job, _ in pair]
        result.append([*setting, pair[0][0], pair[1][0], '3' in suites, paths])
    assert (len(result), sum(row[7] for row in result)) == (491, 143)
    assert (sum(bool(row[8]) for row in result), sum(bool(row[8]) and row[7] for row in result)) == (79, 30)
    output = ROOT / 'data/ga-matched.json'
    output.write_text(json.dumps(result, separators=(',', ':'), allow_nan=False) + '\n')
    print('Verified 491 settings and 79 paired route histories:', sha256(output.read_bytes()).hexdigest())


if __name__ == '__main__':
    export(Path(sys.argv[1]))
