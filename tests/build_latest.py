import argparse
from collections import Counter
import csv
import gzip
from hashlib import sha256
import json
from pathlib import Path


def read_source(path):
    raw = Path(path).read_bytes()
    return json.loads(gzip.decompress(raw)), sha256(raw).hexdigest()


def export(prepared_path, playback_path, epoch_path, destination):
    prepared, prepared_sha = read_source(prepared_path)
    playback, playback_sha = read_source(playback_path)
    epoch, epoch_sha = read_source(epoch_path)
    assert prepared_sha == 'd64ff2600a3e4b2f93cd0769fe0146429909f0c99cc7112dc8436488576315e5'
    assert playback_sha == '9fbb9bd0131a7e98564930cafc84737fb1d51e7064d5a1c9ea358770d056b1c1'
    assert epoch_sha == '6010cdf788a4b2ef55f6625d4ca34deebfca615aa610f67c7518b1b269a39779'
    rows = []
    for record in prepared['records'].values():
        dimensions = record['dimensions']
        allocator, replay, scale = record['memberId'].split('-')
        source = record['outcome']['source_record']
        assert dimensions['allocator'] == allocator and source['reward'] == record['outcome']['reward']
        row = dict(allocator=allocator, replay=replay, scale=float(scale), threat=dimensions['threat'],
                   position=int(dimensions['experiment']), frames=int(source['frame_count']),
                   model=dimensions['model'], reward=source['reward'])
        assert row['frames'] == 4000 + 2000 * (row['position'] - 1)
        rows.append(row)
    coordinates = lambda row: tuple(row[key] for key in ('allocator', 'replay', 'scale', 'threat', 'position'))
    originals = {(coordinates(row), row['model']): row for row in rows}
    assert len(originals) == len(rows) == 7200
    assert len({coordinates(row) for row in rows}) == 1200
    models = ['GNeuralUCB', 'EXPNeuralUCB', 'CPursuitNeuralUCB', 'iCPursuitNeuralUCB', 'iCEpochGreedyNeuralUCB']
    for row in rows:
        oracle = originals[coordinates(row), 'Oracle']['reward']
        assert oracle > 0
        row['rewardPerFrame'] = row['reward'] / row['frames']
        row['oracleAttainment'] = 100 * row['reward'] / oracle
    routes = playback['network']['routes']
    native = []
    for name in models:
        source = epoch['epoch'] if name == 'iCEpochGreedyNeuralUCB' else playback['policies'][name]['strategy']['M0']
        selected = [row for row in rows if row['allocator'] == 'Default' and row['replay'] == 'T'
                    and row['scale'] == 1 and row['threat'] == 'adaptive' and row['position'] == 4 and row['model'] == name]
        assert len(selected) == 1 and source['reward'][-1] == selected[0]['reward']
        assert len(source['route']) == len(source['reward']) == 10000
        assert all(isinstance(route, int) and 0 <= route < len(routes) for route in source['route'])
        counts = Counter(source['route'])
        route_counts = [counts[index] for index in range(len(routes))]
        jain = 100 * sum(route_counts) ** 2 / (len(routes) * sum(value ** 2 for value in route_counts))
        if name != 'iCEpochGreedyNeuralUCB':
            assert abs(jain - source['jain']) < 1e-12
        native.append(dict(model=name, route=source['route'], cumulativeReward=source['reward'],
                           routeCounts=route_counts, routeJain=jain, oracleAttainment=selected[0]['oracleAttainment']))
    product = dict(schema='quantum-research-latest/v1', preparedRevision=prepared['revision'],
                   preparedCompressedSha256=prepared_sha, sourceCommit='e9bb947c5ef9b9018e57974e28219ed0afd9df00',
                   catalogueCommit='61c0abee01b1562748e4d8607acf8113d6585c59',
                   models=models, rows=sorted(rows, key=lambda row: (coordinates(row), row['model'])),
                   native=dict(scope=dict(pipeline=165, study='UCB noisy-link testbed', allocator='Default', replay='T',
                                          scale=1, threat='adaptive', position=4, frames=10000, scenarioSeed=21688),
                               playbackCompressedSha256=playback_sha, epochCompressedSha256=epoch_sha,
                               checkpointSha256=playback['source']['checkpointSha256'],
                               originalResultPipeline=120, originalResultCommit=playback['source']['originalResultCommit'],
                               network=playback['network'], oracleCumulativeReward=playback['oracle']['reward'], models=native))
    destination = Path(destination)
    (destination / 'latest-findings.json').write_text(json.dumps(product, separators=(',', ':'), allow_nan=False) + '\n')
    with (destination / 'latest-outcomes.csv').open('w', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(product['rows'])
    return product


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--prepared', required=True)
    parser.add_argument('--playback', required=True)
    parser.add_argument('--epoch', required=True)
    parser.add_argument('--destination', required=True)
    arguments = parser.parse_args()
    product = export(arguments.prepared, arguments.playback, arguments.epoch, arguments.destination)
    print(json.dumps(dict(status='PASS', outcomes=len(product['rows']), matchedConditions=1200,
                          policies=len(product['models']), nativeHistories=len(product['native']['models']))))
