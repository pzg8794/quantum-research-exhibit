// Pure label geometry. Recorded scatter coordinates and input items are untouched.
export function measureScatterLabel(text,{fontSize=12}={}){
  const size=Number.isFinite(fontSize)&&fontSize>0?fontSize:12;
  // Deliberately overestimate ordinary UI glyphs; full-width characters retain
  // at least one em. Padding is included in the returned collision footprint.
  const ems=[...String(text??'')].reduce((sum,char)=>sum+(char.codePointAt(0)>255?1.1:.78),0);
  return {width:Math.ceil(ems*size)+8,height:Math.ceil(size*1.45)+4,fontSize:size,padding:4};
}

const overlaps=(a,b,gap=2)=>a.left<b.right+gap&&a.right+gap>b.left&&a.top<b.bottom+gap&&a.bottom+gap>b.top;
const rectangle=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,x:left,y:top,width,height});

/**
 * Return a parallel array of label placements. lx/ly use SVG text-anchor=start
 * and the normal alphabetic baseline. box includes conservative text padding.
 * Every visible label stays inside the plot and avoids all labels and markers.
 * A hidden label has null geometry; its original item remains unchanged.
 */
export function placeScatterLabels(items,{left,right,top,bottom,fontSize=12}={}){
  const values=Array.isArray(items)?items:[];
  const validBounds=[left,right,top,bottom].every(Number.isFinite)&&right>left&&bottom>top;
  const markerBoxes=values.filter(item=>Number.isFinite(item.x)&&Number.isFinite(item.y))
    .map(item=>rectangle(item.x-8,item.y-8,16,16));
  const placed=[];
  return values.map(item=>{
    const measured=measureScatterLabel(item.text,{fontSize}),hidden={lx:null,ly:null,showLabel:false,box:null};
    if(!validBounds||!Number.isFinite(item.x)||!Number.isFinite(item.y)||!String(item.text??'').trim()||measured.width>right-left||measured.height>bottom-top)return hidden;
    const {width,height,padding}=measured;
    const candidates=[];
    // Prefer close labels, then search deterministic expanding rings. No
    // candidate changes a point coordinate or the ordering of source records.
    for(const distance of [12,22,36,54,78,108,148]){
      candidates.push(
        [item.x+distance,item.y-height/2],
        [item.x-distance-width,item.y-height/2],
        [item.x-width/2,item.y-distance-height],
        [item.x-width/2,item.y+distance],
        [item.x+distance,item.y-distance-height],
        [item.x-distance-width,item.y-distance-height],
        [item.x+distance,item.y+distance],
        [item.x-distance-width,item.y+distance]
      );
    }
    for(const [candidateLeft,candidateTop] of candidates){
      const box=rectangle(candidateLeft,candidateTop,width,height);
      if(box.left<left||box.right>right||box.top<top||box.bottom>bottom)continue;
      if(placed.some(other=>overlaps(box,other))||markerBoxes.some(marker=>overlaps(box,marker)))continue;
      placed.push(box);
      return {lx:box.left+padding,ly:box.top+padding+measured.fontSize,showLabel:true,box};
    }
    return hidden;
  });
}
