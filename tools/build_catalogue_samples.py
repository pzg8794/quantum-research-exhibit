"""Build one-page public samples from a curated excerpt list and public HTML only.

Run python3 tools/build_catalogue_samples.py with reportlab installed.
No manuscript, author data, private manifest or account is an input.
"""
from pathlib import Path
import re
from xml.etree import ElementTree as ET
from urllib.parse import urljoin

from reportlab.lib.colors import HexColor
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://pzg8794.github.io/quantum-research-exhibit/'
INK, TEAL, GREY = '#172c46', '#0b6e68', '#455c6d'
RULE, PALE = '#cedcdd', '#eaf4f2'
BLUE, PLUM, RED = '#3267a4', '#735785', '#ac5145'
# Only short, individually checked excerpts from page 1. Never import full texts here.
EXCERPTS = {
    "kernel": "Here the path is fixed: only the latent link qualities and their observations vary. A false qualification admits a configuration below the minimum; a false rejection discards a feasible one. The relative consequences depend on the application.",
    "queue": "If two queues differ in yield by three cases in nearly two thousand reviews, does it matter which one a hospital uses? The count alone says little about who changes places. Even before a scoring rule exists, a preprocessing decision can remove a group from the evidence used to evaluate that rule.",
    "allocation": "An encounter with no admission recorded in the previous year might follow a year without hospitalization or a period of care elsewhere. Those histories look alike to a model. When a hospital can review only a fraction of discharges, how much does an extra slot tell us about who would be reached?",
    "screen": "Suppose a clinic can review one in four referrals. A prior report would help prioritize a referral, but some reports are unavailable at the deadline. Assigning every incomplete record its correct average risk sounds reasonable. What would an audit miss if it counted only the people who received review?",
    "unknown": "If a record says nothing about scalp involvement, should a ranking system treat that silence as evidence against a diagnosis? An explicit negative finding and an unanswered question are different observations. A model may nevertheless receive the same input for both.",
    "hospitals": "Suppose an analyst uses two infection measures to decide whom to contact about prevention. What happens when the dashboard displays only hospitals with both scores? The standardized infection ratio (SIR) compares observed with predicted infections.",
    "alerts": "A policy that requires two consecutive warnings sounds equally demanding for everyone. Yet the evidence available to issue each warning can differ sharply between groups.",
    "rules": "A referral may describe a student as unresponsive without saying whether the question was accessible, whether an interpreter was present, or whether the student answered in writing. A clinician who doubts the label needs time, authority and a route to amend the evidence.",
    "complaints": "The oversight board asks a narrower question: could the institution rule out a specified burden of unresolved obligations among all eligible decisions, including those without a complaint? A board unable to answer should identify which evidence is missing before asking families to supply more.",
    "rounding": "A job applicant can read a published bias audit without seeing a single underlying decision. If the printed rates do not reproduce a reported disparity, the applicant faces a practical problem: which numbers, if any, should they ask the auditor to explain?",
    "hiring": "A recruiter and a model can both reduce a person to the same incomplete record. Returning a decision to a person does little if that person sees only the same empty skills field.",
    "face": "I would not give an agency permission to identify people at a political meeting simply because its software made no mistakes. Perfect identification could accomplish precisely the harm that concerns me: a permanent record of association.",
    "consent": "Here I isolate a narrower question that can be tested against recorded interfaces. Can an auditor infer an available action from the disclosure alone? Web notices record both prose and controls. A visible button can fail.",
    "sensor": "The technical aim was more limited: detect a bounded sign from a trained vocabulary. A word on a screen is not evidence that the system preserved meaning across languages, nor that a learner gained literacy. That distinction changes what counts as success.",
    "sign": "If a system asks a student to repeat a sign, what evidence says the first attempt was inadequate? A low model score alone cannot answer that question. We audit the decision to withhold a prediction by counting correct answers lost as well as errors prevented.",
    "empathy": "I dread waiting for the results. One possible response is Your concern about waiting for the results is understandable. Another is It makes sense to worry about not knowing what the tests will show. If the first is the reference, how much credit should the second lose for changing the words?",
    "trace": "Two implementations can agree on every optimal score yet disagree about which bases pair. This matters when a benchmark grades the selected pairs rather than the optimized score.",
    "folds": "In a coursework experiment, I penalized differences in the mean weighted RNA matching score across input types. The optimization code averaged ratios across validation folds. The final report instead grouped saved results. Did those procedures measure the same disparity?",
    "weight": "A benchmark recommendation implies a target population. A researcher interested in a sparsely represented family may have little reason to trust an average dominated by two other families. Equal weighting is not inherently fairer: it trades the influence of frequent records for that of potentially small groups."
}

fonts = Path('/System/Library/Fonts/Supplemental')
sans, bold, serif = 'Helvetica', 'Helvetica-Bold', 'Times-Roman'
if (fonts / 'Georgia.ttf').is_file():
    for face in ['Arial', 'Arial Bold', 'Georgia']:
        pdfmetrics.registerFont(TTFont(face, str(fonts / (face + '.ttf'))))
    sans, bold, serif = 'Arial', 'Arial Bold', 'Georgia'


def sample(article):
    key = article.attrib['id'].removeprefix('study-')
    title = article.findtext('./div/h3')
    excerpt = EXCERPTS[key]
    assert 20 <= len(excerpt.split()) <= 55
    idx, version = [el.text for el in article.findall('.//div[@class="meta"]/span')]
    portal = article.find('.//a[@class="btn portal"]').attrib['href']
    assert re.fullmatch(r'[\w-]+\.html#[\w-]+', portal)
    path = article.find('.//a[@class="btn primary paper"]').attrib['href']
    assert path == f'samples/{key}.pdf'
    c = Canvas(str(ROOT / path), pagesize=(612, 792), invariant=True)
    c.setTitle('Research sample | ' + title)
    c.setAuthor('Research catalogue')
    c.setCreator('Research catalogue')
    c.setSubject('Short excerpt from an unpublished manuscript and a public result')

    def text(x, y, value, face=sans, size=12, color=INK, right=False):
        c.setFont(face, size)
        c.setFillColor(HexColor(color))
        width = pdfmetrics.stringWidth(value, face, size)
        assert (x - width >= 35 if right else x + width <= 577), (key, value)
        (c.drawRightString if right else c.drawString)(x, 792-y, value)

    def box(x, y, w, h, color):
        c.setFillColor(HexColor(color))
        c.rect(x, 792-y-h, w, h, stroke=0, fill=1)

    def lines(x, y, value, face, size, width, step, color=INK):
        for line in simpleSplit(value, face, size, width):
            text(x, y, line, face, size, color)
            y += step
        return y

    text(42, 42, 'RESEARCH  /  MANUSCRIPT SAMPLE', bold, 10, TEAL)
    text(570, 42, f'{idx}   /   {version}', bold, 10, GREY, True)
    box(42, 55, 528, 1, RULE)
    y = lines(42, 92, title, serif, 24, 526, 29)
    assert y <= 180, key
    text(42, y+7, 'EXCERPT   /   PAGE 1', bold, 10, TEAL)
    begin = y + 24
    y = lines(59, y+39, '“' + excerpt + '”', serif, 14, 508, 20)
    box(42, begin, 2.5, y-begin-12, TEAL)
    chart = article.find('figure')
    rows = chart.findall('div/div')
    signed = 'signed' in chart.find('div').get('class','')
    start = max(305, y+11)
    height = 194
    box(42, start, 528, height, PALE)
    text(62, start+25, 'SELECTED RESULT', bold, 10, TEAL)
    end = lines(62, start+50, chart.findtext('figcaption'), bold, 14, 485, 16)
    assert end < start + 87
    # Bar intervals come from the same public chart, including its signed axis.
    for n, row in enumerate(rows):
        baseline = start + 90 + (n+.5)*88/len(rows)
        label = row.findtext('span')
        labels = simpleSplit(label, sans, 10.7, 178)
        assert len(labels) <= 2, (key, label)
        lines(62, baseline+4-6*(len(labels)-1), label, sans, 10.7, 178, 12)
        x, w = 253, 224
        left, width = map(float, re.findall(r'([\d.]+)%', row.find('.//i').get('style')))
        assert 0 <= left <= left + width <= 100.0001
        box(x, baseline-5, w, 10, '#d5e4e4')
        color = RED if 'negative' in row.get('class') else [BLUE, TEAL, PLUM][n]
        if width:
            box(x+w*left/100, baseline-5, w*width/100, 10, color)
        if signed:
            box(x+w/2-.4, baseline-8, .8, 16, INK)
        text(549, baseline+4, row.findtext('b'), bold, 11.5, INK, True)

    y = start + height + 33
    text(42, y, 'INTERPRETATION', bold, 10, TEAL)
    y = lines(42, y+25, article.findtext('./div/p'), sans, 13, 523, 18)
    assert y <= 684, (key, y)
    box(42, 692, 528, 1, RULE)
    for x, label, url in [(42, 'Open project portal', BASE+portal),
                          (225, 'View in catalogue', urljoin(BASE, 'catalogue.html#study-'+key))]:
        text(x, 722, label, bold, 12, TEAL)
        w = pdfmetrics.stringWidth(label, bold, 12)
        box(x, 725, w, .65, TEAL)
        c.linkURL(url, (x, 62, x+w, 85), thickness=0)
    text(42, 755, 'Excerpt from an unpublished manuscript. The chart and interpretation are from the research catalogue.', sans, 10, GREY)
    text(570, 755, '1 / 1', bold, 10, GREY, True)
    c.showPage()
    c.save()


if __name__ == '__main__':
    content = (ROOT / 'catalogue.html').read_text(encoding='utf-8')
    articles = [ET.fromstring(m) for m in re.findall(r'<article .*?</article>', content, re.S)]
    assert len(articles) == len(EXCERPTS) == 19
    assert {a.get('id') for a in articles} == {'study-'+k for k in EXCERPTS}
    (ROOT / 'samples').mkdir(exist_ok=True)
    for a in articles:
        sample(a)
    print(f'Built {len(articles)} public sample PDFs.')
