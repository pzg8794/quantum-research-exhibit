const digest='252364771cb74391c9bb002cea5984f8a40f4b8f08bff2fec37df809932d754c';
const names=['G','EXP3'];
const colors=['#3469ad','#0b8677'];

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

export async function recording(panel) {
  const response=await fetch(new URL('./data/latest-findings.json',import.meta.url));
  const bytes=await response.arrayBuffer();
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
  if(!response.ok || sha!==digest) throw Error('Recording checksum mismatch');
  const {network,models,oracleCumulativeReward:oracle}=JSON.parse(new TextDecoder().decode(bytes)).native;
  const traces=['GNeuralUCB','EXPNeuralUCB'].map(model=>models.find(row=>row.model===model));
  const draw=networkMap(network);
  panel.innerHTML=`<div class="mediation-controls">
    <button type="button" data-start>▶ Play</button><button type="button" data-back aria-label="Previous decision">−1</button>
    <button type="button" data-next aria-label="Next decision">+1</button>
    <label>Step size during playback<select><option value="1">1 decision</option><option value="100" selected>100 decisions</option><option value="500">500 decisions</option></select></label>
    <label class="native-frame-control">Decision <input type="range" min="1" max="10000" value="1000"><output></output></label>
    <button type="button" data-end>Final frame</button></div>
    <div class="grid2" data-maps></div>
    <h3>Cumulative reward relative to Oracle</h3><div data-curve></div>
    <p class="caption">The highlighted path is the route selected at the displayed frame. Route counts include all decisions up to that point. Curves sample every 100 frames; the vertical marker tracks the slider.</p>`;
  const slider=panel.querySelector('input');
  const play=panel.querySelector('[data-start]');
  const x=frame=>56+820*frame/10000;
  const series=traces.map(trace=>trace.cumulativeReward.map((reward,index)=>100*reward/oracle[index]));
  const maximum=Math.max(100,...series.flat());
  const y=value=>180-154*value/maximum;
  panel.querySelector('[data-curve]').innerHTML=`<svg viewBox="0 0 920 215" width="100%" role="img" aria-label="Cumulative Oracle attainment. G in blue, EXP3 in green.">
    ${[0,25,50,75,100].map(value=>`<path d="M56 ${y(value)}H876" stroke="#d6e0e6"/><text x="47" y="${y(value)+5}" text-anchor="end" font-size="14">${value}%</text>`).join('')}
    ${[0,2000,4000,6000,8000,10000].map(frame=>`<text x="${x(frame)}" y="204" text-anchor="middle" font-size="14">${frame}</text>`).join('')}
    ${series.map((scores,index)=>`<polyline fill="none" stroke="${colors[index]}" stroke-width="3" points="${Array.from({length:100},(_,slot)=>[x((slot+1)*100),y(scores[(slot+1)*100-1])]).join(' ')}"/>`).join('')}
    <line y1="20" y2="180" stroke="#213448" stroke-dasharray="4 3" stroke-width="2"/></svg>`;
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
    panel.querySelector('[data-maps]').innerHTML=traces.map((trace,index)=>{
      const route=trace.route[frame-1];
      const counts=network.routes.map(()=>0);
      for(let step=0;step<frame;step++) counts[trace.route[step]]++;
      return `<div class="ga-route"><h3 style="color:${colors[index]}">${names[index]} · R${route+1} <span>${series[index][frame-1].toFixed(2)}%</span></h3>
        <p>${network.routes[route].nodes.join(' → ')} · ${network.routes[route].qubits} qubits</p>
        ${draw(route,colors[index])}
        <div class="ga-counts">${counts.map((value,slot)=>`<div style="border-color:${slot===route?colors[index]:'#dbe5ec'}">R${slot+1}<b>${value}</b></div>`).join('')}</div></div>`;
    }).join('');
    if(frame===10000) pause();
  }
  slider.oninput=()=>{pause();display(Number(slider.value));};
  panel.querySelector('[data-back]').onclick=()=>{pause();display(Math.max(1,Number(slider.value)-1));};
  panel.querySelector('[data-next]').onclick=()=>{pause();display(Math.min(10000,Number(slider.value)+1));};
  panel.querySelector('[data-end]').onclick=()=>{pause();display(10000);};
  play.onclick=()=>{
    if(timer) return pause();
    if(slider.value==='10000') display(1);
    play.textContent='Ⅱ Pause';
    timer=setInterval(()=>display(Math.min(10000,Number(slider.value)+Number(panel.querySelector('select').value))),450);
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden) pause();});
  new IntersectionObserver(entries=>{if(!entries[0].isIntersecting)pause();}).observe(panel);
  display(1000);
}
