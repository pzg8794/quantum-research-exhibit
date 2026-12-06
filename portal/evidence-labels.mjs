// Transient presentation names only. Exact reference values remain untouched.
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const own=(object,key)=>object!=null&&Object.hasOwn(object,key)?object[key]:undefined;
const opaque=value=>typeof value==='string'&&(/(?:sha256:)?[a-f0-9]{40,}/iu.test(value)||/^(?:pipeline-record|held-stratum|schedule|quantum-fairness|drive-object):/u.test(value)||/(?:^|[^A-Za-z0-9_-])[A-Za-z0-9_-]{30,}(?:$|[^A-Za-z0-9_-])/u.test(value));
const scalar=value=>typeof value==='string'||typeof value==='number';

export function readableDatasetLabel(value){
  const label=String(value??'').replace(/^TEST sample\s*·\s*/iu,'').replace(/\s*·\s*\d+(?:\.\d+)?%\s*$/u,'').trim();
  const pipeline=label.match(/\bpipeline\s*\d+\b/iu)?.[0],runs=label.match(/\b\d+\s*runs?\b/iu)?.[0];
  return pipeline&&runs?pipeline+' · '+runs:label&&!opaque(label)?label:'Selected prepared dataset';
}

export class EvidenceLabels {
  constructor({dataset={},metadata={}}={}){
    this.datasetLabel=readableDatasetLabel(dataset?.label??metadata?.label??metadata?.dataset?.label);
    this.entries=new Map();this.counters=new Map();
    this.add(dataset?.datasetId??metadata?.datasetId,this.datasetLabel+' · dataset identity','Dataset');
    this.add(dataset?.revision??metadata?.revision,this.datasetLabel+' · prepared revision','Revision');
    const manifest=metadata?.preparedManifest;
    this.add(manifest?.sha256,this.datasetLabel+' · prepared manifest','Manifest');
    this.add(manifest?.id??manifest?.path,this.datasetLabel+' · prepared manifest reference','Manifest');
    const publication=metadata?.publicationRef??dataset?.publicationRef;
    this.addReference(publication,this.datasetLabel+' · datalake publication','Publication');
  }
  add(value,label,kind='Reference'){
    if(!scalar(value)||value==='')return;
    const exact=String(value);
    if(!this.entries.has(exact))this.entries.set(exact,{label,kind,exact});
    return this.entries.get(exact).label;
  }
  numbered(kind){const next=(this.counters.get(kind)??0)+1;this.counters.set(kind,next);return next;}
  addReference(reference,label,kind='Source'){
    if(scalar(reference)){this.add(reference,label,kind);return;}
    if(!reference||typeof reference!=='object')return;
    const fields={id:'reference',providerId:'provider ID',provider_id:'provider ID',objectId:'object ID',artifactId:'artifact ID',path:'dated path',sha256:'SHA-256',content_sha256:'SHA-256',revision:'revision'};
    for(const [field,description] of Object.entries(fields))this.add(own(reference,field),label+' · '+description,kind);
    if(opaque(reference.version))this.add(reference.version,label+' · publication version',kind);
    for(const field of ['artifactRef','sourceArtifactRef'])if(own(reference,field)&&typeof reference[field]==='object'){
      for(const [key,description] of Object.entries(fields))this.add(own(reference[field],key),label+' · '+description,kind);
    }
  }
  recordLabel(row,index){
    const d=own(row,'dimensions')??{};
    const details=[d.allocator,d.replay,d.capacity==null?null:'×'+d.capacity,d.run==null?null:'run '+d.run,d.horizon==null?null:d.horizon+' frames',d.threat,d.policy??d.model].filter(value=>scalar(value)&&value!==''&&!opaque(String(value)));
    return details.length?details.join(' · '):this.datasetLabel+' · prepared context '+(index+1);
  }
  addRecord(row,index){
    const id=own(row,'id')??own(row,'recordId'),label=this.recordLabel(row,index);
    this.add(id,label,'Prepared context');
    const population=own(row,'population');
    if(scalar(population)&&!this.entries.has(String(population))){
      const recordedLabel=own(row,'label');
      this.add(population,typeof recordedLabel==='string'&&recordedLabel&&!opaque(recordedLabel)?recordedLabel:this.datasetLabel+' · source group '+this.numbered('source group'),'Source group');
    }
    const refs=own(row,'sourceRefs');
    for(const reference of Array.isArray(refs)?refs:refs?[refs]:[]){
      const identity=reference?.id??reference?.provider_id??reference?.providerId??reference?.artifactId??reference?.content_sha256??reference?.sha256;
      const known=identity==null?null:this.entries.get(String(identity));
      const role=reference?.role??reference?.relationship;
      const name=known?.label??this.datasetLabel+' · '+(typeof role==='string'&&role&&!opaque(role)?role:'source artifact')+' '+this.numbered('source artifact');
      this.addReference(reference,name);
    }
  }
  label(value,{fallback=value,role}={}){
    if(typeof value!=='string')return fallback;
    const existing=this.entries.get(String(value));
    if(existing)return existing.label;
    if(role&&opaque(String(value)))return this.add(value,this.datasetLabel+' · '+role+' '+this.numbered(role),role);
    return fallback;
  }
  render(){
    if(!this.entries.size)return '';
    return `<details data-reference-dictionary data-disclosure="reference-dictionary"><summary>Reference dictionary</summary><p>Readable names refer to the exact original dataset, manifests and source evidence below.</p><div class="workspace-table-scroll"><table><thead><tr><th>Readable reference</th><th>Exact original</th></tr></thead><tbody>${[...this.entries.values()].map(entry=>`<tr><th>${escape(entry.label)}</th><td><code style="white-space:normal;overflow-wrap:anywhere;word-break:break-word">${escape(entry.exact)}</code></td></tr>`).join('')}</tbody></table></div></details>`;
  }
}

export function evidenceLabelsForEntry(entry){
  const dataset=entry.dataset??entry.catalog?.datasets?.find(row=>row.datasetId===entry.selectedDatasetId)??{};
  return new EvidenceLabels({dataset:{...dataset,datasetId:entry.selectedDatasetId??dataset.datasetId,revision:entry.selectedRevision??dataset.revision},metadata:entry.handle?.metadata??{}});
}
