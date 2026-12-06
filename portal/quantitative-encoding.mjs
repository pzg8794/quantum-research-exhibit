// Presentation only: callers supply scientific admission and a complete shared scope.
const finite = value => typeof value === 'number' && Number.isFinite(value);
export const ENCODING_PALETTE=Object.freeze({positive:'#087f6d',negative:'#bb3b51',paper:'#f8f8f9',zero:'#ffffff'});
const neutral = ENCODING_PALETTE.zero, ink = '#000000';
const rgb=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16));
const paper=rgb(ENCODING_PALETTE.paper),positive=rgb(ENCODING_PALETTE.positive),negative=rgb(ENCODING_PALETTE.negative);
const luminance = hex => {const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;};
const blend = (start,end,t) => '#'+start.map((v,i)=>Math.round(v+(end[i]-v)*t).toString(16).padStart(2,'0')).join('');
export function sharedDomain(values,{type='absolute'}={}) {
 if(!['absolute','signed'].includes(type))throw new TypeError('Unknown encoding type');
 let min=0,max=0;for(const value of values)if(finite(value)){min=Math.min(min,value);max=Math.max(max,value);}
 if(type==='signed'){const extent=Math.max(Math.abs(min),Math.abs(max));return Object.freeze([-extent,extent]);}
 return Object.freeze([min,max]);
}
export class QuantitativeEncoding {
 constructor({domain,type='absolute',label=''}={}) {
  if(!['absolute','signed'].includes(type)||!Array.isArray(domain)||domain.length!==2||!domain.every(finite)||domain[0]>domain[1])throw new TypeError('A finite ordered domain and known type are required');
  if(type==='signed'&&domain[0]!==-domain[1])throw new TypeError('Signed encoding requires a symmetric domain');
  this.domain=Object.freeze([...domain]);this.type=type;this.label=String(label);Object.freeze(this);
 }
 describe(value,{eligible=true}={}) {
  let state=!eligible||value===null||value===undefined?'unavailable':!finite(value)?'invalid':value<this.domain[0]||value>this.domain[1]?'out-of-domain':value===0?'zero':'value';
  const admitted=state==='value'||state==='zero',direction=!admitted?'none':value===0?'zero':value<0?'negative':'positive';
  const extent=Math.max(Math.abs(this.domain[0]),Math.abs(this.domain[1]));
  const magnitude=admitted&&extent?Math.abs(value)/extent:0;
  const signed=this.type==='signed'||this.domain[0]<0;
  const fill=state==='zero'?neutral:!admitted?'transparent':blend(paper,signed&&value<0?negative:positive,magnitude);
  // Pick the stronger WCAG contrast, independent of hue or metric meaning.
  const light=admitted?luminance(fill):1,textInk=1.05/(light+0.05)>(light+0.05)/0.05?'#ffffff':ink;
  return Object.freeze({state,type:this.type,value,direction,magnitude,fill,ink:textInk,glyph:!admitted?'—':state==='zero'?(this.type==='signed'?'=':'○'):signed?(value<0?'−':'+'):'▰'});
 }
}
