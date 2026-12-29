// Preserve native model entries verbatim; append only new actual deployment aliases.
const modelId=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=256&&!/[\x00-\x1f\x7f]/u.test(x);
export function mergeAzureDeploymentRows(existing,adopted,manual) {
 if(existing!==undefined&&!Array.isArray(existing))throw Error('PAIR_AZURE_SETUP_INVALID_MODELS');
 const rows=[...(existing??[])],seen=new Set();
 for(const row of rows){if(!modelId(row?.id)||seen.has(row.id))throw Error('PAIR_AZURE_SETUP_INVALID_MODELS');seen.add(row.id);}
 for(const candidate of [...adopted,...manual.map(id=>({id}))]){
  if(!modelId(candidate?.id))throw Error('PAIR_AZURE_SETUP_INVALID_MODELS');
  if(seen.has(candidate.id))continue;
  rows.push({id:candidate.id,...typeof candidate.modelName==='string'&&candidate.modelName!==candidate.id?{name:candidate.modelName}:{}});
  seen.add(candidate.id);
 }
 if(!rows.length||rows.length>256)throw Error('PAIR_AZURE_SETUP_INVALID_MODELS');
 return rows;
}
