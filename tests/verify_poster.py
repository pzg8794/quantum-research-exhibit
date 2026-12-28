"""Validate the poster-backed panels without running experiments."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]


def read_pinned(checkout, reference):
    _, owner, repo, kind, revision, filename = urlsplit(reference['url']).path.split('/', 5)
    assert (owner, repo, kind) == ('pzg8794', 'DSCI602-Capstone_Report', 'blob')
    assert re.fullmatch(r'[a-f0-9]{40}', revision) and filename.startswith('poster/')
    raw = subprocess.check_output(['git', '-C', str(checkout), 'show', f'{revision}:{filename}'])
    assert sha256(raw).hexdigest() == reference['sha256']
    return json.loads(raw)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source-checkout', type=Path)
    args = parser.parse_args()
    data = json.loads((ROOT / 'data/poster-evidence.json').read_bytes())
    page = (ROOT / 'index.html').read_text()
    sections = ['problem', 'families', 'evidence', 'p159-comparison', 'threats',
                'mediation', 'm4-analysis', 'decisions', 'quantum-kernel', 'sources']
    positions = [page.index(f'id="{section}"') for section in sections]
    assert positions == sorted(positions)
    assert re.findall(r'data-num="(\d+)"', page) == [f'{number:02}' for number in range(1, 10)]
    explorer = page[positions[2]:positions[3]]
    assert explorer.count('role="tab"') == 4
    assert page.count('id="latest-explorer"') == 1
    assert re.search(r'</section>\s*<section [^>]*id="m4-analysis"', page)

    assert len(data['access']) == 4
    totals = {measure: {group: sum(row[measure][group] for row in data['access'])
              for group in ('steady', 'bursty')} for measure in ('awarded', 'offered')}
    assert totals == {'awarded': {'steady': 355, 'bursty': 157},
                      'offered': {'steady': 512, 'bursty': 488}}
    rates = {group: 100 * totals['awarded'][group] / totals['offered'][group] for group in ('steady', 'bursty')}
    assert all(f'{rate:.1f}%' in page for rate in rates.values())
    assert f'{rates["steady"] - rates["bursty"]:.1f} <small>pp' in page
    for row in data['access']:
        assert sum(row['awarded'].values()) == 128 and sum(row['offered'].values()) == 250
        for group in ('steady', 'bursty'):
            assert f"{row['awarded'][group]}/{row['offered'][group]}" in page
    assert 'Illustrative routes · schematic only' in page

    raw = (ROOT / "data/family-checkpoints.json").read_bytes()
    checkpoints = json.loads(raw)
    assert checkpoints["schema"] == "quantum-research-family-checkpoints/v1"
    assert len(checkpoints["families"]) == 8
    for family, projection in zip(data["families"], checkpoints["families"], strict=True):
        assert family["pipeline"] == projection["pipeline"]
        assert set(projection["leaders"]) == {"3", "5", "8", "10"}
        for position, leader in projection["leaders"].items():
            assert leader["conditions"] == family["conditions"] * int(position) // 10
        endpoint = projection["leaders"]["10"]
        assert endpoint["model"] == family["model"] and endpoint["percent"] == family["percent"]
    assert sha256(raw).hexdigest() in page
    assert len(data['families']) == len({row['pipeline'] for row in data['families']}) == 8
    for row in data['families']:
        card = re.search(rf'data-family-pipeline="{row["pipeline"]}">(.*?)</article>', page).group(1)
        # Retain the private source identifier in the historical ledger, not in visitor links.
        assert f'/quantum-pipeline-{row["pipeline"]}/' in row['source']
        assert row['source'] not in card
        assert 'href="data/family-checkpoints.json"' in card
        assert f'aria-label="Historical checkpoint summary for P{row["pipeline"]}"' in card
        assert f'{row["percent"]:.2f}%' in card and f'{row["conditions"]:,}' in card
    assert 'href="catalogue.html#scope"' in page
    catalogue = (ROOT / 'catalogue.html').read_text()
    assert 'id="scope"' in catalogue
    studies = re.findall(r'href="([\w-]+\.html)#(study-[\w-]+)"', catalogue)
    assert len(studies) == len(set(key for _, key in studies)) == 18
    for project, key in studies:
        target = (ROOT / project).read_text()
        assert target.count(f'id="{key}"') == 1
        assert f'href="catalogue.html#{key}"' in target
    assert sum(row['model'] in {'iCPursuitNeuralUCB', 'iCEpochGreedyNeuralUCB'} for row in data['families']) == 5

    cells = data['tradeoff']['cells']
    assert len(cells) == len({(row['allocator'], row['threat']) for row in cells}) == 20
    assert data['tradeoff']['scope']['conditions'] == 18
    assert sum(row['attainmentDeltaPP'] > 0 for row in cells) == 20
    assert sum(row['routeJainDeltaPP'] < 0 for row in cells) == 19
    for field, size, expected in [('attainmentDeltaPP', 'attainmentConditions', 60),
                                  ('routeJainDeltaPP', 'jainConditions', 18)]:
        html_cells = re.findall(rf'data-support="{expected}"[^>]*>([^<]+)</td>', page)
        assert all(row[size] == expected for row in cells)
        assert sorted(html_cells) == sorted(f'{row[field]:+.2f}'.replace('-', '−') for row in cells)

    if args.source_checkout:
        m0 = read_pinned(args.source_checkout, data['sources']['m0'])
        poster = read_pinned(args.source_checkout, data['sources']['poster'])
        for row, original in zip(data['access'], m0['routes'], strict=True):
            assert all(row[key] == original[key] for key in ('awarded', 'offered'))
        for row, original in zip(data['families'], poster['familyEvidence']['rows'], strict=True):
            assert (row['pipeline'], row['conditions'], row['model'], row['percent']) == (
                original['pipeline'], original['conditionsPerPolicy'], original['topModel'], original['oracleAttainmentPct'])
        for row, gain, fair in zip(cells, poster['GapTiles'], poster['FairTiles'], strict=True):
            assert (row['allocator'], row['threat']) == (gain['allocator'], gain['threat']) == (fair['allocator'], fair['threat'])
            assert abs(row['attainmentDeltaPP'] - (float(gain['alternative_efficiency_pct']) -
                                                   float(gain['baseline_efficiency_pct']))) < 1e-10
            assert row['routeJainDeltaPP'] == float(fair['route_jain_delta_pp'])
        assert all(data['tradeoff'][key] == poster['workedExample'][key] for key in ('means', 'scope'))
    print('PASS: v6 section order, four destinations, eight family sources, and all 40 trade-off cells')


if __name__ == '__main__':
    main()
