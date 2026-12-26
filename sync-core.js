(function(root){
'use strict';
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function merge(base,local,remote,path,conflicts){
 if(equal(local,base))return clone(remote);
 if(equal(remote,base)||equal(local,remote))return clone(local);
 if(object(base)&&object(local)&&object(remote)){
  const result={};
  for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
   const v=merge(base[k],local[k],remote[k],path+'.'+k,conflicts);if(v!==undefined)result[k]=v;
  }
  return result;
 }
 conflicts.push(path);return clone(local);
}
function mergeSnapshots(base,local,remote){
 const result={},conflicts=[];
 for(const key of Object.keys(local)){
  const b=base[key]||[],l=local[key]||[],r=remote[key]||[];
  if([b,l,r].every(a=>Array.isArray(a)&&a.every(x=>x?.id)&&new Set(a.map(x=>x.id)).size===a.length)){
   const maps=[b,l,r].map(a=>new Map(a.map(x=>[x.id,x])));
   result[key]=[...new Set([...r,...l,...b].map(x=>x.id))].map(id=>merge(...maps.map(m=>m.get(id)),key+'/'+id,conflicts)).filter(x=>x!==undefined);
  }else result[key]=merge(b,l,r,key,conflicts);
 }
 return {result,conflicts};
}
const api={equal,clone,mergeSnapshots};
if(typeof module!=='undefined')module.exports=api;else root.KrugSyncCore=api;
})(typeof globalThis==='undefined'?this:globalThis);
