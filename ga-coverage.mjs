import {palette, policies, scoresFor, selectMatched} from './ga-analysis.mjs?v=10';

const rules = ['None','Stochastic','Markov','Adaptive','OnlineAdaptive'];
const digits = value => value.toLocaleString('en-US');
const percent = value => value.toFixed(2)+'%';
const labels = {
  full:'Both selectors have validated results against the same three controls. Only these settings enter the five-model rankings.',
  standard:'Only CPursuitNeuralUCB is verified here. Compare it with the three controls on these same settings, not with the other selector.',
  informed:'Only iCPursuitNeuralUCB is verified here. Its three controls are matched to these settings, not to the other selector’s sample.',
  repairs:'These Dynamic, Tb ×2 Adaptive repairs use their own matched controls and Oracle. They are not pooled with historical results.',
  pending:'Neither Pursuit outcome has been verified for these settings. No score is inferred from the historical configuration.'
};

export function coverage(data,count,filters) {
  const select = rows => selectMatched(rows,count,filters);
  const singles = select(data.partial);
  return {
    full:select(data.matched),
    standard:singles.filter(row=>row[7]!==null),
    informed:singles.filter(row=>row[8]!==null),
    repairs:select(data.separate),
    pending:select(data.pending)
  };
}

export function ledgerCSV(groups) {
  const rows = [['evidence','allocator','replay','scale','threat','position','oracle_reward_per_frame',...policies.map(name=>name+'_oracle_pct')]];
  for(const [group,settings] of Object.entries(groups)){
    for(const row of settings){
      const scores=group==='pending'?Array(policies.length).fill(null):scoresFor(row);
      rows.push([group,row[0],row[1],row[2],rules[row[3]],row[4],row[9],...scores]);
    }
  }
  return rows.map(row=>row.join(',')).join('\r\n');
}

export function mountCoverage(panel,data,pause,table,populations,names){
  const buttons=[...panel.querySelectorAll('[data-group]')];
  const save=panel.querySelector('#ga-ledger-save');
  const detail=panel.querySelector('#ga-ledger-detail');
  const strip=panel.querySelector('.ga-ledger-strip');
  let active='full';
  let network='159';
  let checkpoint;
  let groups;
  function show(){
    const rows=groups[active];
    buttons.forEach(button=>button.setAttribute('aria-pressed',button.dataset.group===active));
    const description='<p>'+labels[active]+'</p>';
    if(!rows.length){
      detail.innerHTML=description+'<p>No settings in this group for the current filters and checkpoint.</p>';
      return;
    }
    let content;
    if(active==='pending'){
      content=table(['Allocator','Replay','Scale','Threat','Position'],rows.map(row=>[row[0],row[1],'×'+row[2],rules[row[3]],row[4]]));
    }else{
      const scores=rows.map(scoresFor);
      const individual=active==='repairs';
      const columns=individual?rows.map(row=>((row[4]+1)*2)+'k frames'):['Mean % of Oracle','Settings'];
      content=table(['Model',...columns],policies.flatMap((name,index)=>{
        const values=scores.map(row=>row[index]);
        if(values[0]===null)return [];
        const mean=values.reduce((sum,value)=>sum+value,0)/values.length;
        return [[`<span class="ga-key" style="--model:${palette[index]}">${name}</span>`,...(individual?values.map(percent):[percent(mean),digits(rows.length)])]];
      }));
    }
    detail.innerHTML=description+'<div class="table-scroll" tabindex="0" role="region" aria-label="Selected coverage group">'+content+'</div>';
  }
  panel.querySelector('.ga-ledger-tabs').onclick=event=>{
    const button=event.target.closest('[data-group]');
    if(!button)return;
    pause();
    active=button.dataset.group;
    show();
  };
  save.onclick=()=>{
    pause();
    const link=document.createElement('a');
    link.download=names[network]+'-P'+network+'-coverage-'+checkpoint+'.csv';
    link.href='data:text/csv;charset=utf-8,'+encodeURIComponent(ledgerCSV(groups));
    link.click();
  };
  return (count,filters,visible)=>{
    panel.hidden=!visible;
    if(!visible)return;
    checkpoint=count;
    network=filters.network;
    const hybrid=network==='159';
    panel.querySelector('.eyebrow').textContent=names[network]+' · P'+network;
    groups=hybrid?coverage(data,count,filters):{full:selectMatched(populations[network],count,filters)};
    const total=Object.values(groups).reduce((size,rows)=>size+rows.length,0);
    const paired=groups.full.filter(row=>row[11]).length;
    const separate=groups.repairs?.length??0;
    const historical=groups.full.length;
    const matched=historical+separate;
    panel.querySelector('#ga-ledger-status').textContent=digits(matched)+' of '+digits(total)+' settings have all five models through position '+count+'. '+(hybrid?
      digits(historical)+' historical matches enter the rankings; '+digits(paired)+' have all five route histories.'+(separate?' '+digits(separate)+' matched '+(separate===1?'repair uses its':'repairs use their')+' own controls and Oracle.':''):
      'Matched on allocator, replay type, scale, disruption and horizon.');
    if(!groups[active]?.length)active=historical||!separate?'full':'repairs';
    strip.innerHTML=buttons.map(button=>{
      const group=button.dataset.group;
      const size=groups[group]?.length??0;
      button.hidden=!size && (total>0 || group!=='full');
      button.querySelector('strong')?.remove();
      button.insertAdjacentHTML('afterbegin','<strong>'+digits(size)+'</strong>');
      return '<span style="flex:'+size+'"></span>';
    }).join('');
    show();
  };
}
