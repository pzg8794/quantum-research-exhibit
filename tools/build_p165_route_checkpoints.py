"""Project verified saved P165 records for the exhibit. Reads archives only."""
import argparse
from collections import Counter
import gzip
from hashlib import sha1, sha256
import json
import math
from pathlib import Path
import pickle
import tarfile

COMMIT = 'aedc02ac05c704e26de95220e3a79677c1a7d918'
ARCHIVES = {
    'original-5.tar.gz': '67b85b9c9d5ea6fe84903970f8a18ed28990e560eac6915ff374030d0a357120',
    'original-8.tar.gz': '82554c9cad3977a7b696ffd763a89cb0aefcf718bc1bb4573f6939c7a5c2d29e',
    'original-ten.tar.gz': '130db6f2ac6243e967cdf086cf29e84501e18c0901bb59b18c84f7d7fdf249ae',
}
ENDPOINTS = (3, 5, 8, 10)
PURSUIT, EPOCH = 'iCPursuitNeuralUCB', 'iCEpochGreedyNeuralUCB'
STRATEGIES = {'2nd': 'M1', '1st': 'M2', '3rd': 'M3'}


def read_checkpoint(root, pins, name):
    raw = (root / name).read_bytes()
    # Load only bytes already verified against the immutable, trusted checkpoint tree.
    digest = sha1(f'blob {len(raw)}\0'.encode() + raw).hexdigest()
    assert digest == pins[name]['sha'] and len(raw) == pins[name]['size'], name
    return pickle.loads(gzip.decompress(raw) if name.endswith('.gz') else raw), sha256(raw).hexdigest()


def read_replay(root):
    records = {}
    def add(position, rule, scores):
        before_reward, reward, before_jain, jain = scores
        records.setdefault(position, {})[STRATEGIES[rule]] = {
            'beforeReward': before_reward, 'reward': reward, 'beforeJain': 100 * before_jain,
            'jain': 100 * jain,
        }

    for filename, expected in ARCHIVES.items():
        archive = root / filename
        assert sha256(archive.read_bytes()).hexdigest() == expected, filename
        with tarfile.open(archive) as source:
            if filename == 'original-5.tar.gz':
                notebook = json.load(source.extractfile('original-five-finished.ipynb'))
                for i, position in ((7, 4), (9, 5)):
                    for output in notebook['cells'][i]['outputs']:
                        content = ''.join(output.get('text', [])).strip()
                        for line in ([content] if position == 4 else content.splitlines()):
                            if not line.startswith('{'):
                                continue
                            row = json.loads(line)
                            if row.get('case', row.get('experiment')) != f'Default/adaptive/{position}':
                                continue
                            for rule, models in row['by_rule'].items():
                                if position == 4:
                                    metrics = next(model for model in models if model['model'] == PURSUIT)
                                    add(position, rule, [metrics[k] for k in ('reward_before','reward_after','route_jain_before','route_jain_after')])
                                else:
                                    add(position, rule, next(model for model in models if model[0] == PURSUIT)[1:5])
                continue
            for member in source:
                if not member.isfile() or '-native-rows/' not in member.name or not member.name.endswith('.json'):
                    continue
                case = json.load(source.extractfile(member))
                identity = case['identity'].split('/')
                if identity[:3] != ['S1T','Default','adaptive'] or identity[-1] != PURSUIT:
                    continue
                for row in case['rows']:
                    counts = row['route_selections']
                    assert len(counts) == 8 and sum(counts) == 4000 + 2000 * (row['position'] - 1)
                    jain = sum(counts) ** 2 / (8 * sum(n * n for n in counts))
                    assert math.isclose(jain, row['fairness_after'], abs_tol=1e-12)
                    add(row['position'], row['rule'], [row[k] for k in ('reward_before','reward_after','fairness_before','fairness_after')])
    assert sorted(records) == list(range(4,11)) and all(len(row) == 3 for row in records.values())
    return records


def export(root, latest_path, output):
    pins = json.loads((root / 'inputs.json').read_text())
    latest = json.loads(latest_path.read_text())
    cohort = {(row['position'], row['model']): row for row in latest['rows'] if
              (row['allocator'], row['replay'], row['scale'], row['threat']) == ('Default','T',1,'adaptive')}
    topology = latest['native']['network']
    replay = read_replay(root)
    records, playback = [], {}
    for position in range(1, 11):
        early = position <= 3
        runner_name = f'{position}-runner.pkl' + ('.gz' if early else '')
        runner, runner_sha = read_checkpoint(root, pins, runner_name)
        epoch, epoch_digest = read_checkpoint(root, pins, f'{position}-epoch.pkl.gz')
        frames = 4000 + 2000 * (position - 1)
        assert runner['id'] == position and runner['is_complete'] and runner['frames_count'] == frames
        assert (epoch['pipeline'], epoch['execution'], epoch['cohort'], epoch['key'], epoch['model']) == (
            'pipeline-165','p165-paper-4000-2000-10-paper2-t','S1T',f'Default/adaptive/{position}',EPOCH)
        if not early:
            assert (runner['allocator_id'], runner['attack_id']) == ('Default','Adaptive')
            assert epoch['checkpoint_sha256'] == runner_sha
        assert runner['results']['Oracle']['final_reward'] == cohort[position,'Oracle']['reward']
        oracle = runner['results']['Oracle']['model_results']['reward_list']
        record = {'position':position,'frames':frames,'runnerSha256':runner_sha,'epochSha256':epoch_digest,'metrics':{}}
        detail = {'frames':frames,'route':{},'attainment':{}}
        for model, row in ((PURSUIT, runner['results'][PURSUIT]), (EPOCH, epoch['result'])):
            trace = row['model_results']
            route = [int(item[0]) for item in trace['path_action_list']]
            rewards = trace['reward_list']
            assert len(route) == len(rewards) == len(oracle) == frames and all(0 <= n < 8 for n in route)
            assert row['final_reward'] == rewards[-1] == cohort[position,model]['reward']
            totals = Counter(route)
            counts = [totals[i] for i in range(8)]
            record['metrics'][model] = {
                'reward': row['final_reward'] / frames,
                'attainment': 100 * row['final_reward'] / oracle[-1],
                'routeJain': 100 * frames ** 2 / (8 * sum(n*n for n in counts)),
                'routeCounts': counts,
            }
            if position in ENDPOINTS:
                detail['route'][model] = ''.join(map(str, route))
                detail['attainment'][model] = [100 * rewards[i] / oracle[i] if oracle[i] else None for i in range(99,frames,100)]

        if position in replay:
            metrics = record['metrics'][PURSUIT]
            for key, row in replay[position].items():
                assert math.isclose(row['beforeReward'],metrics['reward'],abs_tol=1e-12)
                assert math.isclose(row['beforeJain'],metrics['routeJain'],abs_tol=1e-10)
                record['metrics'][key] = {'reward':row['reward'],'routeJain':row['jain'],
                                          'attainment':100 * row['reward'] * frames / oracle[-1]}

        if position in ENDPOINTS:
            context = runner
            if early:
                context, context_sha = read_checkpoint(root, pins, '3-context.pkl')
                assert context_sha == epoch['checkpoint_sha256'] and context['id'] == position
                assert context['results'][PURSUIT]['model_results']['path_action_list'] == runner['results'][PURSUIT]['model_results']['path_action_list']
                detail['topologySourceSha256'] = context_sha
            env = context['environment']
            assert [list(p) for p in env.noise_model.paths] == [route['nodes'] for route in topology['routes']]
            assert [[node,*metadata['pos']] for node, metadata in sorted(env.topology.nodes(data=True))] == sorted(topology['nodes'])
            assert {frozenset(edge) for edge in env.topology.edges} == {frozenset(edge) for edge in topology['edges']}
            mask = getattr(env,'attack_pattern',None)
            if not early and mask is not None:
                assert mask.shape == (frames,8) and set(mask.flatten()).issubset({0,1})
                detail['availability'] = [sum(int(value) << i for i,value in enumerate(row)) for row in mask]
            playback[position] = detail
        records.append(record)

    product = {'schema':'p165-route-checkpoints/v1','sourceCommit':COMMIT,'scope':'P165 / Default / Adaptive / T / scale 1',
               'replayArchiveSha256':ARCHIVES,'records':records,'playback':playback}
    output.write_text(json.dumps(product, separators=(',',':'), allow_nan=False)+'\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources', type=Path)
    parser.add_argument('latest', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    export(args.sources,args.latest,args.output)
