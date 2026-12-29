// The selected original DSH primitives use string, array and object class inputs.
function names(value:unknown):string {
  if(!value)return '';
  if(typeof value==='string'||typeof value==='number')return String(value);
  if(Array.isArray(value))return value.map(names).filter(Boolean).join(' ');
  if(typeof value==='object')return Object.entries(value).filter(([,on])=>on).map(([key])=>key).join(' ');
  return '';
}
export default function clsx(...values:unknown[]):string{return values.map(names).filter(Boolean).join(' ');}
