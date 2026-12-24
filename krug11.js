(function(root){
'use strict';
const defaults={ref:5,signed:10,personal:4,company:6,cash:0,guide:5,lead:5,record:300,work:600,other:50,common:60,ae:10,aura:10,buga:10,ysog:10};
const wallets={common:'Общее',ae:'AE XL',aura:'AURA 13',buga:'BUGA',ysog:'YSOG'};
const cents=n=>Math.round(Number(n)*100),pct=(n,r)=>Math.round(n*r/100);
function partner(id,name){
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
 if(Object.keys(defaults).some(k=>!Number.isFinite(r[k])||r[k]<0||(!['record','work'].includes(k)&&r[k]>100))||r.guide+r.lead>100||Math.abs(Object.keys(wallets).reduce((a,k)=>a+r[k],0)-100)>1e-7)throw Error('Проверьте ставки и сумму долей копилок (100%).');
}
function calculate(o){
 const r={...defaults,...o.rules};validate(r);
 const gross=cents(o.amount)+cents(o.tip||0),cash=o.method==='Наличные';
 if(!Number.isSafeInteger(gross)||gross<0)throw Error('Некорректная сумма');
 const rate=o.method==='Юрлицо'||cash&&o.company?r.company:r.personal;
 const known=['Перевод','Юрлицо','Наличные'].includes(o.method);
 const tax=known?pct(gross,rate):null,held=o.prepaidTax??(known?pct(gross,cash?r.cash:rate):0);
 const base=gross-held,guide=o.guide?pct(base,r.guide):0,lead=o.lead?pct(base,r.lead):0;
 const type=model(o),after=base-guide-lead;
 const fee=type==='other'?pct(after,r.other):type==='rent'?0:Math.round(cents(r[type])*Math.max(1,o.hours||1));
 const left=after-fee,shares={},credits={},roles=[];
 let rest=left;
 for(const k of ['ae','aura','buga','ysog']){shares[k]=pct(left,r[k]);rest-=shares[k]}
 shares.common=rest;Object.assign(credits,shares);
 let reserve=0,external=0;
 for(const [role,id,value] of [['Сопровождение',o.guide,guide],['Привлечение',o.lead,lead],['Исполнение',o.performer,fee]]){
  if(!value)continue;
  const pending=role==='Исполнение'&&o.saleKind==='remote'&&o.saleStatus!=='done';
  const status=pending||!id?'Резерв':wallets[id]?'В копилку':'Выплачено';
  if(status==='Резерв')reserve+=value;else if(wallets[id])credits[id]+=value;else external+=value;
  roles.push({role,id,value,status});
 }
 return {gross,tax,held,base,guide,lead,fee,left,shares,credits,roles,reserve,external,review:!known||!o.category||fee>0&&!o.performer||left<0};
}
function discounted(total,category,r=defaults){return (cents(total)-pct(cents(total),['ref','signed'].includes(category)?r[category]:0))/100}
const api={defaults,wallets,partner,calculate,discounted,validate,model};
if(typeof module!=='undefined')module.exports=api;else root.Krug11=api;
})(globalThis);
