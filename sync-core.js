(function(root){
'use strict';
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
// Compare JSON records directly. Object key order and omitted undefined fields are immaterial.
function equal(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
 if(Array.isArray(a)){
  if(!Array.isArray(b)||a.length!==b.length)return false;
  for(let i=0;i<a.length;i++)if(!equal(a[i],b[i]))return false;
  return true;
 }
 if(Array.isArray(b))return false;
 for(const k of Object.keys(a)){
  if(a[k]!==undefined&&(!Object.hasOwn(b,k)||!equal(a[k],b[k])))return false;
 }
 for(const k of Object.keys(b))if(b[k]!==undefined&&(!Object.hasOwn(a,k)||a[k]===undefined))return false;
 return true;
}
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
function delta(base,next){
 const changes={};
 for(const [key,rows] of Object.entries(next)){
  const old=base[key]||[];
  if(equal(old,rows))continue;
  if(key==='rules11'){changes[key]={replace:rows};continue;}
  const byId=new Map(old.map(x=>[x.id,x])),ids=new Set(rows.map(x=>x.id));
  if(![...old,...rows].every(x=>x.id)||ids.size!==rows.length)throw Error('Проверьте идентификаторы записей.');
  changes[key]={upsert:rows.filter(x=>!equal(x,byId.get(x.id))),remove:old.filter(x=>!ids.has(x.id)).map(x=>x.id)};
 }
 return changes;
}
function applyDelta(base,changes,allowed){
 const result=Object.fromEntries(allowed.map(k=>[k,base[k]||[]]));
 for(const [key,op] of Object.entries(changes)){
  if(!allowed.includes(key)||key==='walletChanges')throw Error('Недоступная коллекция');
  if(key==='rules11'&&Array.isArray(op.replace)){result[key]=op.replace;continue;}
  if(!Array.isArray(op.upsert)||!Array.isArray(op.remove))throw Error('Неверные изменения');
  const map=new Map(result[key].map(x=>[x.id,x]));
  for(const id of op.remove)map.delete(id);
  for(const row of op.upsert){if(!row?.id||typeof row.id!=='string')throw Error('Нет ID');map.set(row.id,row);}
  result[key]=[...map.values()];
 }
 return result;
}
const api={equal,clone,mergeSnapshots,delta,applyDelta};
if(typeof module!=='undefined')module.exports=api;else root.KrugSyncCore=api;
})(typeof globalThis==='undefined'?this:globalThis);
