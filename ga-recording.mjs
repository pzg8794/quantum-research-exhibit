const digest='252364771cb74391c9bb002cea5984f8a40f4b8f08bff2fec37df809932d754c';
import {policies as names,palette as colors} from './ga-analysis.mjs?v=10';

function networkMap(network) {
  const xs=network.nodes.map(node=>node[1]);
  const ys=network.nodes.map(node=>node[2]);
  const points=new Map(network.nodes.map(([id,left,top])=>[id,[
    35+430*(left-Math.min(...xs))/(Math.max(...xs)-Math.min(...xs)),
    258-223*(top-Math.min(...ys))/(Math.max(...ys)-Math.min(...ys))
  ]]));
  const line=ids=>ids.map(id=>points.get(id).join(',')).join(' ');
  return (index,color)=>{
    const path=network.routes[index].nodes;
    return `<svg viewBox="0 0 500 292" width="100%" role="img" aria-label="Route ${index+1}: ${path.join(' to ')}">
      ${network.edges.map(pair=>`<polyline points="${line(pair)}" fill="none" stroke="#d2dee6" stroke-width="1.4"/>`).join('')}
      <polyline points="${line(path)}" stroke="${color}" stroke-width="5" stroke-linejoin="round" fill="none"/>
      ${[...points].map(([id,[left,top]])=>`<g transform="translate(${left},${top})"><circle r="${path.includes(id)?13:10}" fill="${path.includes(id)?color:'#eef2f4'}" stroke="#95aabe"/><text y="4" text-anchor="middle" font-size="12" fill="${path.includes(id)?'white':'#233950'}">${id}</text></g>`).join('')}</svg>`;
  };
}

export async function recording(panel,corrected) {
  const response=await fetch(new URL('./data/latest-findings.json',import.meta.url));
  const bytes=await response.arrayBuffer();
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
  if(!response.ok || sha!==digest) throw Error('Recording checksum mismatch');
  const {network,models,oracleCumulativeReward:oracle}=JSON.parse(new TextDecoder().decode(bytes)).native;
  const traces=names.map(model=>corrected[model] ? null : models.find(row=>row.model===model));
  const options=names.map((model,index)=>`<option value="${index}">${model}</option>`).join('');
  const draw=networkMap(network);
  panel.innerHTML=`<div class="mediation-controls">
    <label>First model<select data-pick>${options}</select></label>
    <label>Second model<select data-pick>${options}</select></label>
    <button type="button" data-start>▶ Play</button><button type="button" data-back aria-label="Previous decision">−1</button>
    <button type="button" data-next aria-label="Next decision">+1</button>
    <label>Playback step<select data-step><option value="1">1 decision</option><option value="100" selected>100 decisions</option><option value="500">500 decisions</option></select></label>
    <label class="native-frame-control">Decision <input type="range" min="1" max="10000" value="1000"><output></output></label>
    <button type="button" data-end>Final frame</button></div>
    <div class="grid2" data-maps></div>
    <h3>Cumulative reward relative to Oracle</h3><div data-curve></div>
    <p class="caption">The highlighted path is the route selected at the displayed frame. Route counts include all decisions up to that point. Curves sample every 100 frames; the vertical marker tracks the slider.</p>`;
  const picks=[...panel.querySelectorAll("[data-pick]")];
  picks[0].value="4";
  picks[1].value="1";
  const step=panel.querySelector("[data-step]");
  const slider=panel.querySelector('input');
  const play=panel.querySelector('[data-start]');
  const x=frame=>56+820*frame/10000;
  const series=names.map((model,index)=>Array.from({length:100},(_,slot)=>100*(corrected[model]?.[slot][1]??traces[index].cumulativeReward[100*slot+99])/oracle[100*slot+99]));
  const maximum=Math.max(100,...series.flat());
  const y=value=>180-154*value/maximum;
  panel.querySelector('[data-curve]').innerHTML=`<svg viewBox="0 0 920 215" width="100%" role="img" aria-label="Cumulative Oracle attainment for the five NeuralUCB models.">
    ${[0,25,50,75,100].map(value=>`<path d="M56 ${y(value)}H876" stroke="#d6e0e6"/><text x="47" y="${y(value)+5}" text-anchor="end" font-size="14">${value}%</text>`).join('')}
    ${[0,2000,4000,6000,8000,10000].map(frame=>`<text x="${x(frame)}" y="204" text-anchor="middle" font-size="14">${frame}</text>`).join('')}
    ${series.map((scores,index)=>`<polyline fill="none" stroke="${colors[index]}" stroke-width="3" points="${Array.from({length:100},(_,slot)=>[x((slot+1)*100),y(scores[slot])]).join(' ')}"/>`).join('')}
    <line y1="20" y2="180" stroke="#213448" stroke-dasharray="4 3" stroke-width="2"/></svg><div class="ga-record-legend"></div>`;
  let timer;
  function pause() {
    clearInterval(timer);
    timer=null;
    play.textContent='▶ Play';
  }
  function display(frame) {
    slider.value=frame;
    panel.querySelector('output').textContent=frame.toLocaleString('en-US');
    const marker=panel.querySelector('[data-curve] line');
    marker.setAttribute('x1',x(frame));
    marker.setAttribute('x2',x(frame));
    const selected=picks.map(select=>Number(select.value));
    const points=traces.map((trace,index)=>{
      if(trace)return 100*trace.cumulativeReward[frame-1]/oracle[frame-1];
      return frame%100?null:series[index][frame/100-1];
    });
    panel.querySelector('.ga-record-legend').innerHTML=points.map((value,index)=>
      `<div style="color:${colors[index]}">${names[index]} <b>${value===null?'100-frame steps':value.toFixed(2)+'%'}</b></div>`).join('');
    panel.querySelector('[data-maps]').innerHTML=selected.map(index=>{
      const trace=traces[index];
      const snapshot=corrected[names[index]]?.[frame/100-1];
      const route=snapshot?snapshot[0]:trace.route[frame-1];
      const counts=snapshot?snapshot[2]:network.routes.map(()=>0);
      if(!snapshot)for(let slot=0;slot<frame;slot++)counts[trace.route[slot]]++;
      return `<div class="ga-route"><h3 style="color:${colors[index]}">${names[index]} · R${route+1} <span>${points[index].toFixed(2)}%</span></h3>
        <p>${network.routes[route].nodes.join(' → ')} · ${network.routes[route].qubits} qubits</p>
        ${draw(route,colors[index])}
        <div class="ga-counts">${counts.map((value,slot)=>`<div style="border-color:${slot===route?colors[index]:'#dbe5ec'}">R${slot+1}<b>${value}</b></div>`).join('')}</div></div>`;
    }).join('');
  }
  function choose(){
    pause();
    const selected=picks.map(select=>Number(select.value));
    const stride=selected.some(index=>!traces[index])?100:1;
    picks.forEach((select,index)=>{
      for(const option of select.options)option.disabled=Number(option.value)===selected[1-index];
    });
    step.options[0].disabled=stride===100;
    if(Number(step.value)<stride)step.value=String(stride);
    slider.min=slider.step=String(stride);
    for(const [action,direction] of [['back','−'],['next','+']]){
      const button=panel.querySelector('[data-'+action+']');
      button.textContent=direction+stride;
      button.setAttribute('aria-label',direction+stride+' decisions');
    }
    display(Math.max(stride,Math.round(Number(slider.value)/stride)*stride));
  }
  slider.oninput=()=>{pause();display(Number(slider.value));};
  panel.querySelector('[data-back]').onclick=()=>{pause();display(Math.max(Number(slider.min),Number(slider.value)-Number(slider.step)));};
  panel.querySelector('[data-next]').onclick=()=>{pause();display(Math.min(10000,Number(slider.value)+Number(slider.step)));};
  panel.querySelector('[data-end]').onclick=()=>{pause();display(10000);};
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let playing=!motion.matches;
  let visible=false;
  function sync(){
    pause();
    if(!playing||!visible||document.hidden)return;
    play.textContent='Ⅱ Pause';
    timer=setInterval(()=>display(slider.value==='10000'?Number(slider.min):
      Math.min(10000,Number(slider.value)+Number(step.value))),450);
  }
  play.onclick=()=>{playing=!timer;sync();};
  for(const control of [slider,...panel.querySelectorAll('[data-back],[data-next],[data-end]')]){
    control.addEventListener(control===slider?'input':'click',()=>{playing=false;});
  }
  picks.forEach(select=>select.onchange=()=>{choose();sync();});
  document.addEventListener('visibilitychange',sync);
  motion.addEventListener('change',event=>{playing=!event.matches;sync();});
  choose();
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync();}).observe(panel);
}
