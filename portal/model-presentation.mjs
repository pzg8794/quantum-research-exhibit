// Shared presentation identities and explicit-reference value cues.
// No source records, scientific values, group membership or calculations change.
const finite=Number.isFinite;
const identity=value=>String(value??'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const known={
  GNEURALUCB:{color:'#2865ed',shape:'circle'},
  EXPNEURALUCB:{color:'#00a58b',shape:'triangle'},
  CPURSUITNEURALUCB:{color:'#d72891',shape:'square'},
  ICPURSUITNEURALUCB:{color:'#cf920e',shape:'diamond'},
  ORACLE:{color:'#ad5427',shape:'cross'}
};
const tokens={blue:'#2865ed',teal:'#00a58b',purple:'#8257cf',amber:'#cf920e',coral:'#ad5427',slate:'#63748b'};
const palette=['#2865ed','#00a58b','#d72891','#cf920e','#8257cf','#ad5427','#176b84','#a83e76','#647a25','#7d4c9e','#aa5728','#3b7a63','#a04c50','#58719f','#776638','#8a5473'];
const shapes=['circle','triangle','square','diamond','cross'];
const hash=value=>{let code=2166136261;for(const char of String(value))code=Math.imul(code^char.codePointAt(0),16777619);return code>>>0;};
const validColor=value=>{if(/^#[a-f0-9]{3}$/i.test(value??''))return '#'+value.slice(1).split('').map(char=>char+char).join('').toLowerCase();return /^#[a-f0-9]{6}$/i.test(value??'')?value.toLowerCase():tokens[value]??null;};
const policyId=policy=>String(policy.id??policy.label??policy.name??'Model');
const knownModel=policy=>known[identity(policy.id)]??known[identity(policy.label)]??known[identity(policy.name)];

export function modelPresentation(policy,{roster=[]}={}){
  const all=[...roster];if(!all.some(item=>policyId(item)===policyId(policy)))all.push(policy);
  const sorted=[...new Map(all.map(item=>[policyId(item),item])).values()].sort((a,b)=>Number(Boolean(known[identity(policyId(b))]))-Number(Boolean(known[identity(policyId(a))]))||policyId(a).localeCompare(policyId(b)));
  const assigned=new Map(),used=new Set();
  for(const item of sorted){const named=knownModel(item);if(named){assigned.set(policyId(item),named.color);used.add(named.color);}}
  for(const item of sorted){if(assigned.has(policyId(item)))continue;const color=validColor(item.color);if(color&&!used.has(color)){assigned.set(policyId(item),color);used.add(color);}}
  for(const item of sorted){
    const id=policyId(item);if(assigned.has(id))continue;
    const seed=hash(identity(id)),start=seed%palette.length;
    let color=null;
    for(let offset=0;offset<palette.length;offset++){const candidate=palette[(start+offset)%palette.length];if(!used.has(candidate)){color=candidate;break;}}
    if(!color){let attempt=0;do{const h=(seed+attempt*137)%360;const c=.62,x=c*(1-Math.abs((h/60)%2-1)),m=.18;const rgb=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];color='#'+rgb.map(value=>Math.round((value+m)*255).toString(16).padStart(2,'0')).join('');attempt++;}while(used.has(color));}
    assigned.set(id,color);used.add(color);
  }
  const named=knownModel(policy);
  return {...policy,color:assigned.get(policyId(policy)),shape:named?.shape??(shapes.includes(policy.shape)?policy.shape:shapes[hash(identity(policyId(policy)))%shapes.length])};
}

const rgb=hex=>hex.slice(1).match(/../g).map(value=>parseInt(value,16));
const mix=(a,b,amount)=>'#'+rgb(a).map((value,index)=>Math.round(value+(rgb(b)[index]-value)*amount).toString(16).padStart(2,'0')).join('');
const display=value=>value!==0&&(Math.abs(value)<.001||Math.abs(value)>=1e6)?value.toExponential(3):new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value);

export function describePerformance(value,{domain,goal='high',reference,mean}={}){
  if(!finite(value))return {fill:'#f1f3f6',ink:'#43536a',glyph:'—',label:'Unavailable',state:'unavailable',value:null};
  const actualDomain=Array.isArray(domain)&&domain.length===2&&domain.every(finite)?domain:[Math.min(0,value),Math.max(0,value)];
  const hasReference=finite(reference),hasMean=finite(mean),benchmark=hasReference?reference:hasMean?mean:null;
  const meanText=hasMean?(value===mean?'equal to':value>mean?'above':'below')+' selected mean '+display(mean):'';
  if(benchmark===null){const span=actualDomain[1]-actualDomain[0],magnitude=span>0?Math.max(0,Math.min(1,(value-actualDomain[0])/span)):0;return {fill:mix('#f6f8fc','#bdd1e9',magnitude*.65),ink:'#17314f',glyph:'•',label:'Recorded value; no comparison reference supplied',state:'recorded',value,goal};}
  const delta=value-benchmark,directed=(goal==='low'?-1:1)*delta;
  const extent=Math.max(Math.abs(actualDomain[0]-benchmark),Math.abs(actualDomain[1]-benchmark),Math.abs(delta),Number.EPSILON);
  const magnitude=Math.min(1,Math.abs(delta)/extent),equal=delta===0;
  const boundedIdeal=hasReference&&actualDomain[0]===0&&actualDomain[1]===100&&((goal==='high'&&reference===100)||(goal==='low'&&reference===0));
  const proximity=boundedIdeal?Math.max(0,Math.min(1,goal==='low'?1-value/100:value/100)):null;
  const fill=boundedIdeal?mix('#fff1db','#b5dfcf',proximity):equal?(hasReference?'#e6f3ed':'#eef1f5'):mix('#f8fafc',directed>0?'#b5dfcf':'#f0c3ca',.2+.7*magnitude);
  const relation=equal?'At':delta>0?'Above':'Below',benchmarkLabel=hasReference?'reference':'selected mean';
  return {fill,ink:'#17314f',glyph:hasMean?(value===mean?'=':value>mean?'↑':'↓'):equal?'=':delta>0?'↑':'↓',label:relation+' '+benchmarkLabel+' '+display(benchmark)+(equal?'':' by '+display(Math.abs(delta)))+(hasReference&&meanText?'; '+meanText:''),state:equal?'at-reference':directed>0?'toward-goal':'away-from-goal',value,reference:hasReference?reference:null,mean:hasMean?mean:null,delta,goal,magnitude,proximity};
}

// Keep near-reference values distinct from exact equality in fairness readouts.
export function formatReferencePercent(value){
  if(!Number.isFinite(value))return 'Unavailable';
  const rounded=Number(value.toFixed(2));
  if(value!==100&&rounded===100){const precise=Number(value.toFixed(4));return precise===100?(value<100?'<100%':'>100%'):precise.toFixed(4)+'%';}
  if(value!==0&&rounded===0)return value>0?'<0.01%':'>−0.01%';
  return value.toFixed(2)+'%';
}
