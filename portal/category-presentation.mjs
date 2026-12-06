// Nominal category identities only. These colors do not score performance,
// threat severity, source quality or scientific acceptance.
import {modelPresentation} from './model-presentation.mjs';
import {allocatorPresentation} from './allocator-presentation.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const neutral='#758192',ink='#203956';
const scales=new Map([['1','#2865ed'],['1.5','#00a58b'],['2','#8257cf']]);
const tiers=new Map([['LOW','#3979a8'],['MEDIUM','#8b60aa'],['HIGH','#308875']]);
const threats=new Map([['none','#587089'],['stochastic','#3979a8'],['markov','#8b60aa'],['adaptive','#308875'],['onlineadaptive','#a66b35']]);
const axisName=axis=>({policy:'model',capacity:'scale',multiplier:'scale',foundation:'tier'}[axis]??axis);
const absent=value=>value===null||value===undefined||value===''||value==='__unknown__';
const aggregate=value=>value==='__all__'||/^(all|overall)$/i.test(String(value??''));
const threatKey=value=>String(value).toLowerCase().replace(/[\s_-]/g,'');
const tint=(color,amount)=>'#'+color.slice(1).match(/../g).map(pair=>Math.round(255+(parseInt(pair,16)-255)*amount).toString(16).padStart(2,'0')).join('');
const symbols={circle:'●',triangle:'▲',square:'■',diamond:'◆',cross:'✚'};

export function categoryPresentation(axis,value,{roster=[]}={}){
  axis=axisName(axis);
  const missing=absent(value),all=aggregate(value),multiple=Array.isArray(value);
  let label=missing?'Not recorded':all?'All':multiple?'Mixed '+axis+' values':String(value),color=neutral,shape='circle',known=false;
  if(!missing&&!all&&!multiple){
    if(axis==='allocator'){
      const identity=allocatorPresentation(value);label=identity.displayLabel;color=identity.edge;
      return {axis,value,label,displayLabel:label,color,tint:identity.tint,rowTint:tint(color,.025),edge:identity.edge,ink,shape,known:identity.edge!=='#c4cad3'};
    }
    if(axis==='model'){
      const policy=typeof value==='object'?value:roster.find(item=>String(item.id)===String(value))??{id:String(value),label:String(value)};
      const identity=modelPresentation(policy,{roster});color=identity.color;shape=identity.shape;label=identity.label??identity.name??identity.id;known=true;
    }else if(axis==='scale'){
      const numeric=typeof value==='number'?value:Number(String(value).replace(/^×\s*/,''));
      color=scales.get(String(numeric))??neutral;known=scales.has(String(numeric));label='×'+String(Number.isFinite(numeric)?numeric:value);
    }else if(axis==='tier'){
      color=tiers.get(String(value).toUpperCase())??neutral;known=tiers.has(String(value).toUpperCase());
    }else if(axis==='threat'){
      color=threats.get(threatKey(value))??neutral;known=threats.has(threatKey(value));
    }
  }
  return {axis,value,label,displayLabel:label,color,tint:tint(color,.065),rowTint:tint(color,.025),edge:color,ink,shape,known};
}

const style=identity=>`--category-color:${identity.color};--category-tint:${identity.tint};--category-row-tint:${identity.rowTint};--category-edge:${identity.edge};--category-ink:${identity.ink}`;

export function categoryCellHTML(axis,value,options={}){
  if(Array.isArray(value))return [...new Set(value)].map(item=>categoryCellHTML(axis,item,options)).join(' ');
  const identity=categoryPresentation(axis,value,options),exact=typeof value==='object'&&value!==null?value.id:value;
  return `<span class="category-identity category-${esc(identity.axis)}" data-category-axis="${esc(identity.axis)}" data-category-value="${esc(exact)}" style="${style(identity)}" title="${esc(identity.axis+': '+(absent(exact)?'Not recorded':exact))}"><span class="category-icon" aria-hidden="true">${symbols[identity.shape]??symbols.circle}</span><span class="category-label">${esc(identity.displayLabel)}</span></span>`;
}

export function categoryRowAttributes(axis,value,options={}){
  const values=Array.isArray(value)?[...new Set(value)]:[value],identity=categoryPresentation(axis,values.length===1?values[0]:values,options);
  const exact=values.length===1?values[0]:values.join(' | ');
  return `class="category-row category-row-${esc(identity.axis)}" data-category-row="${esc(identity.axis)}" data-category-value="${esc(exact)}" style="${style(identity)}"`;
}

export function threatLegendHTML(values=[]){
  const actual=[...new Set((Array.isArray(values)?values:[values]).flat())].filter(value=>!aggregate(value));
  if(!actual.length)return '';
  return `<div class="category-threat-legend" data-category-threat-legend role="group" aria-label="Threat color key"><strong>Threats</strong>${actual.map(value=>categoryCellHTML('threat',value)).join('')}</div>`;
}
