(function(root){
'use strict';
const defaults={operator:"aura",ops:10,ref:5,signed:10,personal:4,company:6,cash:0,guide:5,lead:5,record:300,work:600,other:50,common:60,ae:10,aura:10,buga:10,ysog:10};
const wallets={common:'Общее',ae:'AE XL',aura:'AURA',buga:'BUGA',ysog:'YSOG'};
const cents=n=>Math.round(Number(n)*100),pct=(n,r)=>Math.round(n*r/100);
function walletId(id){
 return id==='56520b97-4643-4bc2-bf6b-da1feb58dd9f'||/^aura(?:\s*13)?$/i.test(String(id||'').trim())?'aura':id;
}
function partner(id,name){
 if(walletId(id)==='aura'||walletId(name)==='aura')return 'aura';
 const nick=String(name||'').trim().toLowerCase();
 return id==='u1'?'ae':({'ae xl':'ae',aura:'aura','aura 13':'aura',buga:'buga','даня':'buga',ysog:'ysog','даня в кепке':'ysog'})[nick]||'';
}
function model(s){
 const name=String(s.service||s.name||'').trim().toLowerCase();
 if(s.saleKind==='remote')return 'other';
 if(name.includes('аренд'))return 'rent';
 if(/^час(ы)? работы/.test(name))return 'work';
 return /^запись( подкаста)?$/.test(name)||['hourly-recording','svc-podcast-record'].includes(s.serviceId)?'record':'other';
}
function validate(r){
 r={...defaults,...r};if(!Object.hasOwn(wallets,r.operator)||Object.keys(defaults).filter(k=>k!=="operator").some(k=>!Number.isFinite(r[k])||r[k]<0||(!['record','work'].includes(k)&&r[k]>100))||r.guide+r.lead>100||Math.abs(Object.keys(wallets).reduce((a,k)=>a+r[k],0)-100)>1e-7)throw Error('Проверьте ставки и сумму долей копилок (100%).');
}
function calculate(o){
 o={...o,guide:walletId(o.guide),lead:walletId(o.lead),performer:walletId(o.performer)};
 const r={...defaults,...o.rules};validate(r);
 const gross=cents(o.amount)+cents(o.tip||0),cash=o.method==='Наличные';
 if(!Number.isSafeInteger(gross)||gross<0)throw Error('Некорректная сумма');
 const rate=cash?r.cash:o.method==='Юрлицо'?r.company:r.personal;
 const known=['Перевод','Юрлицо','Наличные'].includes(o.method);
 const tax=known?pct(gross,rate):null,held=o.prepaidTax??(tax||0);
 const base=gross-(o.prepaidTax??(known?gross*rate/100:0));
 const g=o.guide?base*r.guide/100:0,l=o.lead?base*r.lead/100:0;
 const after=base-g-l,type=model(o);
 const wage=type==='other'?after*r.other/100:type==='rent'?0:cents(r[type])*Math.max(1,o.hours||1);
 const op=Math.max(0,after-wage)*r.ops/100;
 const raw=Math.max(0,after-wage-op);
 const guide=Math.round(g),lead=Math.round(l),fee=Math.round(wage),operations=Math.round(op);
 const left=gross-held-guide-lead-fee-operations;
 const shares={},credits={},roles=[];
 let rest=Math.max(0,left);
 for(const k of ['ae','aura','buga','ysog']){
  shares[k]=Math.min(rest,pct(raw,r[k]));rest-=shares[k];
 }
 shares.common=rest;Object.assign(credits,shares);
 let reserve=0,external=0;
 for(const [role,id,value] of [['Сопровождение',o.guide,guide],['Привлечение',o.lead,lead],['Исполнение',o.performer,fee],['Операционка',r.operator,operations]]){
  if(!value)continue;
  const pending=['Исполнение','Операционка'].includes(role)&&o.saleKind==='remote'&&o.saleStatus!=='done';
  const status=pending||!id?'Резерв':id==='out'?'К выплате':Object.hasOwn(wallets,id)?'В копилку':'Выплачено';
  if(status==='Резерв')reserve+=value;
  else if(id==='out')credits.common+=value;
  else if(Object.hasOwn(wallets,id))credits[id]+=value;
  else external+=value;
  roles.push({role,id,value,status});
 }
 return {operations,gross,tax,held,base,guide,lead,fee,left,shares,credits,roles,reserve,external,review:!known||!o.category||fee>0&&!o.performer||left<0};
}
function discounted(total,category,r=defaults){return (cents(total)-pct(cents(total),['ref','signed'].includes(category)?r[category]:0))/100}
const api={walletId,defaults,wallets,partner,calculate,discounted,validate,model};
if(typeof module!=='undefined')module.exports=api;else root.Krug11=api;
})(globalThis);
