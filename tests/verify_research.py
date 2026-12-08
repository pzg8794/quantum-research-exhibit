"""Check the public evidence projection and claims without scientific reruns."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
from html.parser import HTMLParser
import json
import math
from pathlib import Path
import re
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parents[1]

def load(path):
    return json.loads((ROOT / path).read_text())

def metrics(rows):
    assert rows
    e = [abs(r['prediction'] - r['target']) for r in rows]
    return sum(e)/len(e), math.sqrt(sum(x*x for x in e)/len(e))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--kernel-original', type=Path)
    parser.add_argument('--replay-original', type=Path)
    args=parser.parse_args()
    manifest=load('data/research-source-manifest.json')
    for path,record in manifest['data'].items():
        body=(ROOT/path).read_bytes()
        assert len(body)==record['bytes'] and sha256(body).hexdigest()==record['sha256'],path
    assert sha256((ROOT/'routing-20261207.html').read_bytes()).hexdigest()==manifest['previousExhibitSha256']
    k=load('data/kernel-study.json');r=load('data/saved-route-study.json')
    assert len(k['parents'])==768 and len(k['predictions'])==14400
    assert Counter(p['split'] for p in k['parents'])=={'train':384,'validation':144,'test':240}
    parents={(p['run'],p['parent']):p for p in k['parents']}
    assert len(parents)==768
    max_formula_difference=0
    for p in k['parents']:
        factors=[]
        for f in p['latent']:
            purified=f*f/(f*f+(1-f)**2)
            factors.append((4*purified-1)/3)
        independent=(1+3*math.prod(factors))/4
        max_formula_difference=max(max_formula_difference,abs(independent-p['target']))
    assert max_formula_difference<3e-16,max_formula_difference
    methods={'quantum','rbf','ridge','analytic','mean'}
    groups=defaultdict(list)
    keys=set()
    for p in k['predictions']:
        key=(p['run'],p['parent'],p['coverage'],p['noise'],p['method'])
        assert key not in keys
        keys.add(key)
        parent=parents[p['run'],p['parent']]
        assert parent['split']=='test' and p['target']==parent['target']
        assert p['method'] in methods and all(math.isfinite(p[f]) for f in ['target','prediction'])
        groups[p['coverage'],p['noise'],p['method']].append(p)
    assert len(groups)==60
    for values in groups.values():
        assert len(values)==240 and Counter(x['run'] for x in values)=={739:80,740:80,741:80}
    for coverage in [1,2,3]:
        for noise in [0,.02,.05,.1]:
            members=[{(p['run'],p['parent'],p['target']) for p in groups[coverage,noise,m]} for m in methods]
            assert all(s==members[0] for s in members)
    expected={'quantum':.05712,'analytic':.05604,'rbf':.05704,'ridge':.06271,'mean':.12013}
    for method,value in expected.items():assert round(metrics(groups[3,.05,method])[0],5)==value
    for method,value in {'quantum':.08821,'analytic':.11196,'ridge':.08776}.items():
        assert round(metrics(groups[3,.1,method])[0],5)==value
    assert metrics(groups[3,0,'analytic'])==(0,0)
    for noise in [0,.02,.05,.1]:
        assert min(methods,key=lambda m:metrics(groups[1,noise,m])[0])=='ridge'
    assert len(k['timings'])==180 and len(k['checks'])==36
    assert all(all(math.isfinite(t[key]) and t[key]>=0 for key in ['fit_seconds','predict_seconds','selection_seconds']) for t in k['timings'])
    assert len(r['observations'])==32 and len({x['routeId'] for x in r['observations']})==8 and r['physicsGroups']==1
    assert metrics([x for x in r['observations'] if x['noise']==0])==(0,0)
    mae,rmse=metrics([x for x in r['observations'] if x['noise']==.05])
    assert abs(mae-.052549238136393644)<1e-15 and abs(rmse-.0608700677862223)<1e-15
    if args.kernel_original:
        body=args.kernel_original.read_bytes();assert sha256(body).hexdigest()==k['sourceSha256'];raw=json.loads(body)
        assert k['parents']==raw['parents'] and k['timings']==raw['timings'] and k['checks']==raw['checks']
        assert k['predictions']==[{key:p[key] for key in ['run','parent','coverage','noise','method','target','prediction']} for p in raw['predictions']]
    if args.replay_original:
        body=args.replay_original.read_bytes();assert sha256(body).hexdigest()==r['sourceSha256'];raw=json.loads(body)
        for old,new in zip(raw['observations'],r['observations']):
            assert all(old[key]==new[key] for key in ['hops','noise','repeat','prediction','target'])
    class Links(HTMLParser):
        def __init__(self):super().__init__();self.ids=[];self.links=[]
        def handle_starttag(self,tag,attrs):
            attrs=dict(attrs)
            if 'id' in attrs:self.ids.append(attrs['id'])
            if tag in ['a','script','link']:
                value=attrs.get('href',attrs.get('src'))
                if value:self.links.append(value)
    page=(ROOT/'index.html').read_text();links=Links();links.feed(page)
    assert len(set(links.ids))==len(links.ids)
    for value in links.links:
        url=urlsplit(value)
        if not url.scheme:
            if url.path:assert (ROOT/unquote(url.path)).exists(),value
            elif url.fragment:assert url.fragment in links.ids,value
    for path in ['index.html','research.css','kernel-explorer.mjs','data/kernel-study.json','data/saved-route-study.json','RESEARCH-SOURCES.md','data/research-source-manifest.json']:
        content=(ROOT/path).read_text()
        assert not re.search(r'/Users/|/home/agent/|/Volumes/|127\.0\.0\.1|localhost|drive\.google\.com|provider_id|driveFileId|ya29\.|ghp_|PRIVATE KEY',content),path
    assert '<iframe' not in page
    assert not re.search(r'localStorage|sessionStorage|setInterval|WebSocket', (ROOT/'kernel-explorer.mjs').read_text())
    print(json.dumps({'passed':True,'kernelPredictions':14400,'independentParentTargets':768,'maxTargetDifference':max_formula_difference,'kernelConditions':12,'matchedMethods':5,'analyticReplayObservations':32,'historicalArticlePreserved':True,'localLinks':'valid','privacyAllowlist':'passed'}))

if __name__=='__main__':main()
