import argparse
import csv
import gzip
import hashlib
import json
import re
from fractions import Fraction
from html.parser import HTMLParser
from itertools import product
from pathlib import Path
from urllib.parse import unquote, urlsplit


FIELDS = ['allocator', 'baseFrames', 'capacity', 'captures', 'environment', 'frameStep', 'horizon', 'mode', 'model', 'position', 'rewardPerFrame', 'scale', 'scheduleSize', 'threat']
COORDINATES = [field for field in FIELDS if field not in ('allocator', 'model', 'rewardPerFrame')]
MODELS = ['EXPNeuralUCB', 'iCPursuitNeuralUCB']
ALLOCATORS = ['Default', 'Dynamic']
EXPECTED_COUNTS = {6: 3000, 100: 1500, 110: 1500, 120: 3000, 130: 500, 140: 4535, 141: 960, 142: 1200, 143: 1440, 155: 5400, 157: 1800, 159: 2550, 165: 4500, 167: 5000}
EXPECTED_MEANS = {'Default': {'EXPNeuralUCB': 0.5165275258251315, 'iCPursuitNeuralUCB': 0.5153960930821125}, 'Dynamic': {'EXPNeuralUCB': 0.6480502275232284, 'iCPursuitNeuralUCB': 0.6852833776117059}}
EXPECTED_DISPLAY_STUDIES = {100: 'Quantum BGP', 110: 'QuARC', 120: 'UCB', 130: 'DQN', 165: 'UCB', 167: 'QuARC'}


def checksum(content):
    return hashlib.sha256(content).hexdigest()


def same_value(first, second):
    return type(first) is type(second) and json.dumps(first, sort_keys=True) == json.dumps(second, sort_keys=True)


class ArticleParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.ids = set()
        self.summary_cells = {}
        self.current_stat = None
        self.in_records = False
        self.current_record = None
        self.in_cell = False
        self.current_cell = ''
        self.records = []
        self.svg_titles = 0

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        if 'id' in attributes:
            assert attributes['id'] not in self.ids, 'Duplicate HTML identity'
            self.ids.add(attributes['id'])
        for key in ('href', 'src'):
            if key in attributes:
                self.links.append(attributes[key])
        if tag == 'title':
            self.svg_titles += 1
        if tag == 'table' and attributes.get('id') == 'records':
            self.in_records = True
        if self.in_records and tag == 'tr' and 'data-allocator' in attributes:
            self.current_record = []
        if self.current_record is not None and tag == 'td':
            self.in_cell = True
            self.current_cell = ''
        if tag == 'td' and ('data-mean' in attributes or 'data-difference' in attributes):
            self.current_stat = attributes.get('data-mean', attributes.get('data-difference'))
            self.summary_cells[self.current_stat] = ''

    def handle_data(self, content):
        if self.current_stat is not None:
            self.summary_cells[self.current_stat] += content
        if self.in_cell:
            self.current_cell += content

    def handle_endtag(self, tag):
        if tag == 'td':
            if self.in_cell:
                self.current_record.append(self.current_cell)
            self.in_cell = False
            self.current_stat = None
        if tag == 'tr' and self.current_record is not None:
            self.records.append(self.current_record)
            self.current_record = None
        if tag == 'table':
            self.in_records = False


def verify_csv(destination, rows):
    with destination.open(newline='') as handle:
        reader = csv.DictReader(handle)
        assert reader.fieldnames == ['rowId', *FIELDS], f'CSV schema: {destination.name}'
        actual = list(reader)
    assert len(actual) == len(rows)
    for exported, expected in zip(actual, rows):
        for key, value in expected.items():
            expected_text = 'null' if value is None else str(value)
            assert exported[key] == expected_text, f'CSV precision or missingness: {destination.name} {key}'


def verify(root, capture, receipt_path):
    catalogue = json.loads((root / 'data/comparison-catalog.json').read_text())
    finding = json.loads((root / 'data/finding.json').read_text())
    assert set(catalogue) == {'schema', 'profileCount', 'rowCount', 'fields', 'profiles'}
    assert catalogue['profileCount'] == len(catalogue['profiles']) == 14
    assert catalogue['rowCount'] == sum(EXPECTED_COUNTS.values()) == 36885
    assert catalogue['fields'] == ['rowId', *FIELDS]
    assert set(finding) == {'schema', 'pipelineId', 'family', 'threat', 'environment', 'models', 'allocators', 'matchingCoordinates', 'crossAllocatorContext', 'statistics', 'rowCount', 'rows', 'pairs'}
    assert finding['models'] == MODELS and finding['allocators'] == ALLOCATORS
    assert finding['pipelineId'] == 6 and finding['threat'] == finding['environment'] == 'onlineadaptive'
    assert finding['matchingCoordinates'] == COORDINATES
    profiles = {}
    owned_files = ['routing-20261207.html', 'styles.css', 'exhibit.js', 'README.md', 'tests/verify_exhibit.py', 'data/comparison-catalog.json', 'data/finding.json', 'data/finding.csv']
    for entry in catalogue['profiles']:
        assert set(entry) == {'pipelineId', 'family', 'label', 'rowCount', 'json', 'csv', 'horizons', 'modes', 'scheduleSizes'}
        pipeline = entry['pipelineId']
        assert pipeline in EXPECTED_COUNTS and pipeline not in profiles
        if pipeline in EXPECTED_DISPLAY_STUDIES:
            assert entry['label'].split(' · ')[1] == EXPECTED_DISPLAY_STUDIES[pipeline]
        for field in ('json', 'csv'):
            assert re.fullmatch(r'data/comparisons/[a-z0-9]+-p[0-9]+\.' + field, entry[field])
            owned_files.append(entry[field])
        profile = json.loads((root / entry['json']).read_text())
        assert set(profile) == {'schema', 'pipelineId', 'family', 'rowCount', 'fields', 'rows'}
        assert profile['pipelineId'] == pipeline and profile['family'] == entry['family']
        assert len(profile['rows']) == profile['rowCount'] == entry['rowCount'] == EXPECTED_COUNTS[pipeline]
        assert profile['fields'] == ['rowId', *FIELDS]
        assert len({row['rowId'] for row in profile['rows']}) == len(profile['rows'])
        for row in profile['rows']:
            assert set(row) == set(FIELDS) | {'rowId'}
            assert re.fullmatch(r'row-[a-f0-9]{64}', row['rowId'])
            for key, value in row.items():
                if key != 'rowId' and isinstance(value, str):
                    assert re.fullmatch(r'[A-Za-z0-9 ._-]+', value), f'Unexpected scientific string: {key}'
                if key not in ('rowId', 'allocator', 'model', 'mode', 'threat', 'environment'):
                    assert value is None or type(value) in (int, float)
        assert entry['horizons'] == sorted({row['horizon'] for row in profile['rows']})
        assert entry['modes'] == sorted({row['mode'] for row in profile['rows']})
        assert entry['scheduleSizes'] == sorted({row['scheduleSize'] for row in profile['rows']})
        verify_csv(root / entry['csv'], profile['rows'])
        profiles[pipeline] = profile
    assert set(profiles) == set(EXPECTED_COUNTS)
    selected = [row for row in profiles[6]['rows'] if row['allocator'] in ALLOCATORS and row['model'] in MODELS and row['threat'] == row['environment'] == 'onlineadaptive']
    assert len(selected) == len(finding['rows']) == finding['rowCount'] == 120
    assert {row['rowId']: row for row in selected} == {row['rowId']: row for row in finding['rows']}
    verify_csv(root / 'data/finding.csv', finding['rows'])
    expected_grid = set(product(('T', 'Tb'), (1.0, 1.5, 2.0), (4000, 6000, 8000, 10000, 12000)))
    expected_pairs = {}
    for allocator in ALLOCATORS:
        coordinate_sets = []
        recomputed = {}
        for model in MODELS:
            records = [row for row in selected if row['allocator'] == allocator and row['model'] == model]
            assert len(records) == 30
            assert {(row['mode'], row['scale'], row['horizon']) for row in records} == expected_grid
            assert all(row['baseFrames'] == 4000 and row['frameStep'] == 2000 and row['scheduleSize'] == 5 for row in records)
            assert all(0 <= row['rewardPerFrame'] <= 1 for row in records), 'Plotted reward outside the chart range'
            coordinates = {tuple(row[field] for field in COORDINATES): row for row in records}
            assert len(coordinates) == len(records)
            coordinate_sets.append(coordinates)
            recomputed[model] = float(sum((Fraction(row['rewardPerFrame']) for row in records), Fraction()) / len(records))
            assert recomputed[model] == EXPECTED_MEANS[allocator][model] == finding['statistics'][allocator]['means'][model]
        assert set(coordinate_sets[0]) == set(coordinate_sets[1])
        assert finding['statistics'][allocator]['countPerModel'] == 30
        assert finding['statistics'][allocator]['difference'] == recomputed[MODELS[1]] - recomputed[MODELS[0]]
        for coordinates, first in coordinate_sets[0].items():
            second = coordinate_sets[1][coordinates]
            expected_pairs[(allocator, coordinates)] = {'allocator': allocator, 'coordinates': dict(zip(COORDINATES, coordinates)), 'rowIds': [first['rowId'], second['rowId']], 'rewards': {MODELS[0]: first['rewardPerFrame'], MODELS[1]: second['rewardPerFrame']}}
    actual_pairs = {(pair['allocator'], tuple(pair['coordinates'][field] for field in COORDINATES)): pair for pair in finding['pairs']}
    assert len(finding['pairs']) == len(actual_pairs) == 60 and actual_pairs == expected_pairs
    document = (root / 'routing-20261207.html').read_text()
    parser = ArticleParser()
    parser.feed(document)
    assert len(parser.records) == 120
    display_fields = ['allocator', 'model', 'mode', 'scale', 'horizon', 'capacity', 'position', 'scheduleSize', 'baseFrames', 'frameStep', 'captures', 'environment', 'threat', 'rewardPerFrame', 'rowId']
    assert parser.records == [[str(row[field]) for field in display_fields] for row in finding['rows']]
    for allocator in ALLOCATORS:
        for model in MODELS:
            assert parser.summary_cells[f'{allocator}-{model}'] == repr(EXPECTED_MEANS[allocator][model])
        assert parser.summary_cells[allocator] == repr(finding['statistics'][allocator]['difference'])
    assert parser.svg_titles >= 3 and 'prefers-reduced-motion' in (root / 'styles.css').read_text()
    assert 'Not 30 independent repeat trials' in document and 'not a controlled allocator intervention' in document.lower()
    allocator_sets = {allocator: {tuple(row[field] for field in COORDINATES) for row in selected if row['allocator'] == allocator} for allocator in ALLOCATORS}
    assert allocator_sets['Default'] != allocator_sets['Dynamic']
    assert finding['crossAllocatorContext'] == {'fullCoordinateSetsEqual': False, 'differingFields': ['capacity'], 'T': {'Default': [12000.0, 22000.0], 'Dynamic': [12000.0]}, 'Tb': {'Default': [4000.0], 'Dynamic': [4000.0]}}
    assert 'capacities differ across allocators' in document and '22,000' in document
    assert 'Piter Garcia' in document and '36,885' in document
    assert not re.search(r'Paper\s*(?:2|7|8|12)\b', document)
    for pipeline, study in EXPECTED_DISPLAY_STUDIES.items():
        entry = next(item for item in catalogue['profiles'] if item['pipelineId'] == pipeline)
        for extension in ('CSV', 'JSON'):
            assert f'aria-label="Download {entry["label"]} {extension}"' in document
    portal_links = []
    for link in parser.links:
        split = urlsplit(link)
        assert not split.scheme and not split.netloc, 'External article dependency'
        if split.path.startswith('./portal/'):
            portal_links.append(link)
            continue
        if split.path:
            target = (root / unquote(split.path)).resolve()
            assert target.is_relative_to(root) and target.is_file(), f'Missing article file: {split.path}'
        elif split.fragment:
            assert split.fragment in parser.ids, 'Broken in-page link'
    assert len(portal_links) == 1 and portal_links[0].endswith('&datasetProject=DSCI602#fairness/analysis')
    assert 'Hybrid-P6-5run-native-targets-c8aa723d79785d06%3Aframework-native-saved-targets%3Ac8aa723d79785d068ce5118c754c0865b45d90aea66e3955649af40916c19db4' in portal_links[0]
    forbidden = re.compile(r'/(?:Users|home|Volumes)/|(?:127\.0\.0\.1|local(?:host))|(?:drive|docs)\.google\.com|github\.com/pzg|(?:AKIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:ya29\.)[A-Za-z0-9_-]+|(?:ghp_)[A-Za-z0-9]{20,}')
    for relative in owned_files:
        destination = root / relative
        assert destination.is_file() and not destination.is_symlink()
        content = destination.read_text()
        assert not forbidden.search(content), f'Private or operational content: {relative}'
        if destination.suffix == '.js':
            assert not re.search(r'\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage)\b', content)
    result = {'status': 'PASS', 'profiles': 14, 'scientificRows': 36885, 'supportingRows': 120, 'matchedPairs': 60, 'articleFiles': len(owned_files), 'sourceVerification': 'not requested', 'portalBrowserVerification': 'not performed; parent-owned'}
    if capture:
        manifest_bytes = (capture / 'manifest.json').read_bytes()
        manifest = json.loads(manifest_bytes)
        receipt = json.loads(receipt_path.read_text()) if receipt_path else None
        if receipt:
            assert checksum(manifest_bytes) == receipt['captureManifestSha256']
        original_profiles = {}
        for route, entry in manifest['routes'].items():
            compressed = (capture / entry['object']).read_bytes()
            response_bytes = gzip.decompress(compressed)
            assert len(compressed) == entry['gzipBytes'] and checksum(compressed) == entry['gzipSha256']
            assert len(response_bytes) == entry['bytes'] and checksum(response_bytes) == entry['sha256']
            response = json.loads(response_bytes)
            if '/profile?' not in route:
                continue
            original_bytes = response['content'].encode('utf-8')
            assert len(original_bytes) == entry['comparisonEntry']['bytes'] and checksum(original_bytes) == entry['comparisonEntry']['sha256']
            original = json.loads(original_bytes)
            pipeline = original['pipelineId']
            original_profiles[pipeline] = original
            public_rows = profiles[pipeline]['rows']
            assert len(original['rows']) == len(public_rows)
            binding = next(item for item in receipt['profiles'] if item['pipelineId'] == pipeline) if receipt else None
            if binding:
                assert binding['contentSha256'] == checksum(original_bytes) and binding['contentBytes'] == len(original_bytes)
                assert len(binding['bindings']) == len(public_rows)
            for index, (source_row, public_row) in enumerate(zip(original['rows'], public_rows)):
                assert set(source_row) == set(FIELDS) | {'id', 'sourceRecordIds'}
                identity = json.dumps({'namespace': 'quantum-research-exhibit/v1', 'pipelineId': pipeline, 'id': source_row['id'], 'sourceRecordIds': source_row['sourceRecordIds']}, sort_keys=True, separators=(',', ':')).encode()
                assert public_row['rowId'] == 'row-' + checksum(identity)
                assert all(same_value(public_row[field], source_row[field]) for field in FIELDS), 'Scientific value changed'
                if binding:
                    assert binding['bindings'][index] == {'rowId': public_row['rowId'], 'id': source_row['id'], 'sourceRecordIds': source_row['sourceRecordIds']}
            assert all(source_row['id'] not in json.dumps(public_rows) for source_row in original['rows'][:3])
        assert len(manifest['routes']) == 16 and set(original_profiles) == set(EXPECTED_COUNTS)
        if receipt:
            assert set(receipt['ownedFiles']) == set(owned_files)
            assert set(receipt['publicFiles']) == set(owned_files)
            for relative, recorded in receipt['publicFiles'].items():
                content = (root / relative).read_bytes()
                assert len(content) == recorded['bytes'] and checksum(content) == recorded['sha256'], f'Build-receipt drift: {relative}'
        result['sourceVerification'] = 'PASS: 16 gzip/response hashes, 14 original content hashes, all values and identities'
        result['privateReceipt'] = 'PASS' if receipt else 'not requested'
    return result


def main():
    arguments = argparse.ArgumentParser(description='Verify the static scientific exhibit without dependencies or network access.')
    arguments.add_argument('--capture', type=Path)
    arguments.add_argument('--receipt', type=Path)
    arguments.add_argument('--report', type=Path)
    options = arguments.parse_args()
    root = Path(__file__).resolve().parents[1]
    assert not options.receipt or options.capture, '--receipt requires --capture'
    if options.report:
        assert not options.report.resolve().is_relative_to(root), 'Keep validation reports outside the public exhibit'
    result = verify(root, options.capture, options.receipt)
    encoded = json.dumps(result, indent=2)
    if options.report:
        options.report.write_text(encoded + '\n')
    print(encoded)


if __name__ == '__main__':
    main()
