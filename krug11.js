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
function ledger(state,bookingDurationMinutes){
 const F=api;
 const entries=[],balances=Object.fromEntries(Object.keys(F.wallets).map(k=>[k,0]));
 let taxes=0,held=0,paid=0,reserve=0,cert=0;
 const actual=state.payments.filter(p=>p.salePaid!==false&&p.saleStatus!=='cancelled');
 const bookings=new Map(),tips=new Map();
 for(const b of state.bookings)if(!bookings.has(b.id))bookings.set(b.id,b);
 for(const t of actual)if(t.tipBookingId&&!tips.has(t.tipBookingId))tips.set(t.tipBookingId,t);
 for(const p of actual){
  if(p.tipBookingId)continue;
  const b=bookings.get(p.bookingId)||{};
  const tip=tips.get(p.bookingId);
  const a=p.fin11||b.fin11||{};
  const id=a.external12?'out':p.employeeId||b.employeeId;
  if(b.studioLines?.length&&p.bookingId){
   for(const [i,line] of b.studioLines.entries()){
    const item={...p,...line,line12:i};
    const o=F.calculate({...item,...a,amount:line.amount,tip:i?0:tip?.amount,method:a.method||p.method,performer:a.artist12||(id==='out'?'out':F.partner(id,p.employee||b.employee)||id),hours:bookingDurationMinutes(line)/60});
    taxes+=o.tax||0;held+=o.held;
    entries.push({p:item,a:{...a,base:line.base},o});
   }
   continue;
  }
  const o=F.calculate({...p,...a,amount:p.amount,tip:tip?.amount,method:a.method||p.method,performer:a.artist12||(id==='out'?'out':F.partner(id,p.employee||b.employee)||id),hours:bookingDurationMinutes(b)/60});
  taxes+=o.tax||0;held+=o.held;
  if(p.saleKind==='certificate'||p.saleKind==='certExtra'){
   cert+=o.gross-o.held;
   entries.push({p,a,o:{...o,roles:[],shares:{},left:0,reserve:0,external:0,review:o.tax===null}});
   continue;
  }
  entries.push({p,a,o});
 }
 for(const p of actual.filter(p=>p.redemption)){
  for(const item of p.redemption.lines){
   const o=F.calculate(item);cert-=o.gross-o.held;
   entries.push({p:{...item,id:p.id,line12:p.redemption.lines.indexOf(item),date:p.redemption.date,client:p.client},a:item,o});
  }
 }
 for(const {o} of entries){
  reserve+=o.reserve;
  if(o.review&&o.tax===null){reserve+=o.gross-o.reserve;continue}
  for(const k in o.shares)balances[k]+=o.credits[k];
 }
 for(const e of state.expenses){
  if(e.tax11)paid+=Math.round(e.amount*100);
  else balances.common-=Math.round(e.amount*100);
 }
 for(const p of state.payouts)if(!p.status||p.status==='Выплачено'){
  const k=p.wallet11||F.partner(p.employeeId,p.employee);
  if(k)balances[k]-=Math.round(p.amount*100);
 }
 for(const row of state.walletChanges||[])if(Object.hasOwn(balances,row.wallet)&&Number.isSafeInteger(row.delta))balances[row.wallet]+=row.delta;
 balances.common-=Math.max(0,paid-held);
 return {entries,balances,taxes,held,paid,reserve,cert};
}
function validateLedger(state){
 const minutes=b=>{
  const d=String(b.duration||'1').replace(',','.');
  const n=Number(d.match(/[0-9.]+/)?.[0]||1);
  return /мин/.test(d)||(/^\d+$/.test(d)&&n>24)?n:n*60;
 };
 const l=ledger(state,minutes),due=new Map(),paid=new Set();
 for(const {p,o} of l.entries){
  if(o.left<0)return 'Стоимость не покрывает начисления.';
  for(const x of o.roles)if(x.status==='К выплате')due.set(JSON.stringify([p.id||p.clientId,p.line12||0,x.role]),x.value);
 }
 for(const e of state.expenses)if(e.out12){
  if(paid.has(e.out12)||due.get(e.out12)!==cents(e.amount))return 'Изменение затрагивает уже оплаченную работу аутсорса. Проверьте выплату.';
  paid.add(e.out12);
 }
 if(l.paid>l.taxes)return 'Сумма уплаченного налога превысит начисления.';
 for(const [k,v] of due)if(!paid.has(k))l.balances.common-=v;
 for(const [k,v] of Object.entries(l.balances))if(v<0)return 'В копилке «'+wallets[k]+'» не хватит '+(-v/100).toFixed(2)+' ₽. Проверьте выплаты и резервы.';
 const ids=new Set();
 for(const p of state.payments){
  if(p.saleKind==='certificate'&&p.redeemedBookingId){
   const b=state.bookings.find(x=>x.id===p.redeemedBookingId);
   const lines=p.redemption?.lines;
   const extras=state.payments.filter(x=>x.id==='extra-'+p.id||x.saleKind==='certExtra'&&x.redeemedBookingId===p.redeemedBookingId);
   const extra=extras[0];
   if(!b||b.status!=='завершено'||b.redeemId!==p.id||b.paymentId!==p.id||
      p.saleStatus!=='done'||!Array.isArray(lines)||lines.length!==1||
      lines[0].serviceId!==b.serviceId||cents(lines[0].amount)!==cents(b.amount)||
      cents(extra?.amount||0)!==Math.max(0,cents(b.amount)-cents(p.amount))||
      extras.length>1||(extra&&(extra.id!=='extra-'+p.id||extra.saleKind!=='certExtra'||extra.redeemedBookingId!==b.id))||
      ids.has('base'+b.id))return 'Проверьте связь сертификата с записью и сумму доплаты.';
   ids.add('base'+b.id);
  }
  if(p.bookingId||p.tipBookingId){
   if(p.salePaid===false||p.saleStatus==='cancelled')return 'Отмените оплату через запись.';
   const b=state.bookings.find(b=>b.id===(p.bookingId||p.tipBookingId));
   const key=(p.tipBookingId?'tip':'base')+(p.bookingId||p.tipBookingId);
   if(ids.has(key)||!b||b.status!=='завершено'||cents(p.amount)!==cents(p.tipBookingId?b.bookingTip?.amount:b.amount))return 'Оплата расходится с бронью. Исправьте сумму в самой записи.';
   ids.add(key);
  }
  if(p.saleKind==='certExtra'&&!state.payments.some(c=>c.redemption&&p.id==='extra-'+c.id))return 'Доплата привязана к сертификату.';
 }
 const activated=new Set();
 for(const b of state.bookings){
  if(!b.redeemId||b.status==='отменено')continue;
  const c=state.payments.find(p=>p.id===b.redeemId&&p.saleKind==='certificate');
  if(!c||activated.has(c.id)||(b.status==='завершено'?c.redeemedBookingId!==b.id:c.saleStatus!=='active'))return 'Сертификат недоступен или уже привязан к записи.';
  activated.add(c.id);
 }
 if(state.bookings.some(b=>b.status==='завершено'&&!ids.has('base'+b.id)))return 'Нельзя отдельно удалить оплату завершённой сессии.';
 if(state.bookings.some(b=>b.status==='завершено'&&b.bookingTip?.amount>0&&!ids.has('tip'+b.id)))return 'Удалите чаевые через запись.';
 return '';
}

const api={ledger,validateLedger,walletId,defaults,wallets,partner,calculate,discounted,validate,model};
if(typeof module!=='undefined')module.exports=api;else root.Krug11=api;
})(globalThis);
