import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
PAGES = {'projects.html', 'threat-aware-routing.html', 'routing.html',
         'quantum-kernel.html', 'bioinformatics.html'}
PRIVACY = re.compile(r'/Users/|/Volumes/|drive\.google\.com|chatgpt\.com/library|a\.run\.app|'
                     r'github\.com/pzg8794/(?!quantum-research-exhibit(?:[/"]|$))|'
                     r'ghp_|github_pat_|BEGIN PRIVATE KEY|reference-fairness-v6', re.I)


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = []
        self.h1 = 0
        self.links = []
        self.scripts = []
        self.current = []
        self.feed(path.read_text())

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'h1':
            self.h1 += 1
        if 'id' in attrs:
            self.ids.append(attrs['id'])
        if tag in {'a', 'link'} and 'href' in attrs:
            self.links.append(attrs['href'])
        if tag == 'script':
            self.scripts.append(attrs.get('src'))
        if attrs.get('aria-current') == 'page':
            self.current.append(attrs.get('href'))


main = Page(ROOT / 'index.html')
assert 'evidence' in main.ids and 'projects.html' in main.links
for name in sorted(PAGES):
    file = ROOT / name
    page = Page(file)
    assert page.h1 == 1 and len(set(page.ids)) == len(page.ids), name
    assert page.current == [name], (name, page.current)
    assert PAGES <= set(page.links) and 'index.html#evidence' in page.links, name
    assert not PRIVACY.search(file.read_text()), name
    if name == 'threat-aware-routing.html':
        assert page.scripts == ['ga-study.mjs?v=11']
        assert {'problem', 'families', 'threats', 'decisions', 'capacity', 'sources', 'findings', 'ga-hybrid', 'shift-checkpoints', 'ga-controls-study', 'ga-coverage', 'ga-ledger', 'ga-ledger-save', 'ga-ledger-detail', 'ga-sample', 'latest-explorer', 'ga-ranking', 'ga-map', 'map-checkpoints', 'ga-detail-map', 'ga-path-table', 'ga-lenses', 'ga-paper-curves', 'ga-pursuit-bars', 'cross-testbeds', 'ga-external'} <= set(page.ids)
    if name in {'projects.html', 'bioinformatics.html'}:
        assert not page.scripts, name
    for reference in [*page.links, *page.scripts]:
        assert reference, name
        address = urlsplit(reference)
        if address.scheme:
            assert address.scheme == 'https', reference
            continue
        target = (ROOT / unquote(address.path)).resolve() if address.path else file
        if target.is_dir():
            target /= 'index.html'
        assert target.is_relative_to(ROOT) and target.is_file(), (name, reference)
        original_snapshot_route = target == ROOT / 'portal/index.html' and reference in main.links
        if address.fragment and not original_snapshot_route:
            assert unquote(address.fragment) in Page(target).ids, (name, reference)
    if name == 'routing.html':
        assert {'latest-explorer', 'p159-comparison', 'reward-heat', 'fairness-heat',
                'mediation-explorer', 'm4-analysis', 'native-decision-panel'} <= set(page.ids)
    if name == 'quantum-kernel.html':
        assert {'problem', 'method', 'design', 'findings', 'replay', 'sources',
                'kernel-explorer', 'kernel-panel', 'replay-panel'} <= set(page.ids)
        assert any(script.startswith('kernel-explorer.mjs') for script in page.scripts)
print('PASS: five pages, shared navigation, legacy route, unique IDs, local links and privacy boundary')
