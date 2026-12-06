// Display-only natural ordering. Never rewrites source arrays, identities or exports.
const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const string=value=>typeof value==='string'&&value.trim()?value.trim():null;
// Sort by the displayed dataset/record name, retaining the original inspection index.
export function sortNamedTableEntries(records,labelFor){
  return records.map((record,index)=>({record,index,label:String(labelFor(record,index)??'')}))
    .sort((a,b)=>collator.compare(a.label,b.label)||a.index-b.index);
}
export function preparedFilename(record){
  for(const key of ['filename','originalFilename','original_filename']){const value=string(record?.[key]);if(value)return value;}
  for(const reference of record?.sourceRefs??[])for(const source of [reference,reference?.artifactRef,reference?.sourceArtifactRef])for(const key of ['filename','originalFilename','original_filename']){const value=string(source?.[key]);if(value)return value;}
  return null;
}
export function sortPreparedRecords(records,{labelFor=record=>record?.label??record?.name??record?.id??record?.recordId??''}={}){
  return records.map((record,index)=>({record,index,filename:preparedFilename(record),label:String(labelFor(record)??''),id:String(record?.id??record?.recordId??'')})).sort((a,b)=>collator.compare(a.filename??a.label,b.filename??b.label)||collator.compare(a.label,b.label)||collator.compare(a.id,b.id)||a.index-b.index).map(item=>item.record);
}
