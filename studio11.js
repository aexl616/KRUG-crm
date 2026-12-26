(function(){
'use strict';
const F=Krug11,E=escapeSettingsText,M=n=>money(n/100);
const labels={ops:"Операционка, %",ref:'Реферал, %',signed:'Подписант, %',personal:'Физлицо, %',company:'Юрлицо, %',cash:'Резерв наличных, %',guide:'Сопровождение, %',lead:'Лидогенерация, %',record:'Запись, ₽/ч',work:'Час работы, ₽/ч',other:'Исполнение, %',...F.wallets};
const rules=()=>({...F.defaults,...state.rules11?.[0]});
function people(){
 const names={...F.wallets,out:'Аутсорс'};
 for(const u of state.users||[])if(u.active!==false&&!F.partner(u.id,u.name))names[u.id]=u.name;
 return names;
}
const select=(key,label,options,value)=>`<label class="sale-field">${label}<select name="${key}">${Object.entries(options).map(([k,v])=>`<option value="${E(k)}" ${k===value?'selected':''}>${E(v)}</option>`).join('')}</select></label>`;
const methods={'Перевод':'Перевод','Юрлицо':'Юрлицо / ИП','Наличные':'Наличные'};
const performers={ae:'AE XL',aura:'AURA',buga:'BUGA',ysog:'YSOG',out:'Аутсорс'};
function fields(old={},cert=false,booking=false){
 const a=old.fin11||{},r={...rules(),...a.rules},opts={'':'Не назначен',...people()};
 return `<div class="field full k11" data-fin11>
 <div data-pay12 ${booking?'hidden':''}>${select('pay11' ,'Оплата',{'':'Выберите оплату','Наличные':'Наличные · '+r.cash+'%','Перевод':'Перевод · '+r.personal+'%','Юрлицо':'Юрлицо · '+r.company+'%'},a.method||old.method||'').replace('<select ',booking?'<select disabled required ':'<select required ')}</div>
 ${booking?`<div data-artist12 hidden>${select('artist12','Исполнитель',performers,a.artist12||(a.external12?'out':F.partner(old.employeeId,old.employee)||'ae')).replace('<select ','<select disabled ')}</div>`:''}
 <label class="sale-field" data-cash11 ${!booking&&a.method==='Наличные'?'':'hidden'}><span><input type="checkbox" name="company11" ${a.company?'checked':''}> Юрлицо / ИП</span></label>
 ${cert?'':select('category11','Категория',{organic:'Органический',ref:'Реферал −'+r.ref+'%',signed:'Подписант −'+r.signed+'%'},a.category)+select('guide11','Сопровождение',opts,F.walletId(a.guide))+select('lead11','Лидогенерация',opts,F.walletId(a.lead))+select('operator12','Операционка',F.wallets,r.operator)}
 <output class="full" data-result11></output></div>`;
}
function terms(data,old,price){
 const prev=old?.fin11,r={...rules(),...prev?.rules},category=data.category11||'organic';
 if(Object.hasOwn(F.wallets,data.operator12))r.operator=data.operator12;
 const base=Number(price);
 return {rules:r,category,base,amount:F.discounted(base,category,r),artist12:Object.hasOwn(performers,data.artist12)?data.artist12:prev?.artist12||(prev?.external12?'out':''),method:data.pay11||prev?.method||'',company:data.company11==='on',guide:data.guide11||'',lead:data.lead11||''};
}
function preview(e){
 const form=e.target.form,box=form?.querySelector('[data-fin11]');
 if(!box)return;
 const d=Object.fromEntries(new FormData(form)),a=terms(d,state.bookings.find(b=>b.id===d.id),d.amount||0);
 box.querySelector('[data-cash11]').hidden=d.pay11!=='Наличные';
 const s=serviceById(d.serviceId),o=F.calculate({...a,performer:a.artist12||d.employeeId,tip:d.bookingTipAmount,service:s?.name,serviceId:s?.id,hours:bookingDurationMinutes(d)/60,saleKind:form.id?'':'remote'});
 if(!d.pay11){box.querySelector('output').textContent='Стоимость '+money(a.amount);return}
 box.querySelector('output').textContent='К оплате '+M(o.gross)+o.roles.filter(x=>x.id==='out').map(x=>' · Аутсорс '+x.role+' '+M(x.value)).join('')+' · скидка '+money(a.base-a.amount)+' · НПД '+M(o.tax)+(d.category11?' · сопровождение '+M(o.guide)+' · привлечение '+M(o.lead)+' · исполнитель '+M(o.fee)+' · операционка '+M(o.operations||o.roles.find(x=>x.role==='Операционка')?.value||0)+' · остаток '+M(o.left):'');
}
for(const type of ['input','change'])document.addEventListener(type,preview);
function ledger(){
 const entries=[],balances=Object.fromEntries(Object.keys(F.wallets).map(k=>[k,0]));
 let taxes=0,held=0,paid=0,reserve=0,cert=0;
 const actual=state.payments.filter(p=>p.salePaid!==false&&p.saleStatus!=='cancelled');
 for(const p of actual){
  if(p.tipBookingId)continue;
  const b=state.bookings.find(x=>x.id===p.bookingId)||{};
  const tip=actual.find(x=>x.tipBookingId&&x.tipBookingId===p.bookingId);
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
function cashState(){
 const extra=ledger().entries.flatMap(({p,o})=>o.roles.filter(x=>x.status==='Выплачено').map(x=>({date:x.role==='Исполнение'&&p.deliveredOn||p.date,category:'Вознаграждение',title:x.role,amount:x.value/100})));
 return {...state,expenses:[...state.expenses,...extra]};
}
function walletHistory(){
 const rows=[...(state.walletChanges||[])].reverse();
 return `<details class="card section sale-completed"><summary>История корректировок · ${rows.length}</summary>${rows.map(r=>`<p style="overflow-wrap:anywhere">${E(new Date(r.createdAt).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'}))} · ${E(r.author)} · ${E(F.wallets[r.wallet])} <b>${r.delta>0?'+':''}${M(r.delta)}</b>${r.note?' · '+E(r.note):''}</p>`).join('')||'<p>Корректировок пока нет</p>'}</details>`;
}
function walletDelta(mode,value,before){
 const raw=String(value).trim().replace(',','.');
 if(!/^\d{1,8}(\.\d{1,2})?$/.test(raw))return null;
 const n=Math.round(Number(raw)*100);
 const delta=mode==='set'?n-before:mode==='add'?n:-n;
 return Number.isSafeInteger(delta)&&delta!==0&&Math.abs(delta)<=1000000000&&(before+delta>=0||delta>0)?delta:null;
}
document.addEventListener('click',event=>{
 const key=event.target.closest('[data-wallet-edit]')?.dataset.walletEdit;
 if(!key||!isManagerRole()||!Object.hasOwn(F.wallets,key))return;
 const before=ledger().balances[key],version=KrugCloudState.version(),id=crypto.randomUUID();
 const d=document.createElement('dialog');
 d.className='card wallet-editor';
 d.innerHTML=`<form><h2>Копилка · ${E(F.wallets[key])}</h2><p>Сейчас <b>${M(before)}</b></p>
 <div class="k11">${select('mode','Действие',{set:'Задать остаток',add:'Добавить',subtract:'Вычесть'},'set')}
 <label>Сумма, ₽<input name="rub" required inputmode="decimal" autocomplete="off" placeholder="0,00" autofocus></label>
 <label style="grid-column:1/-1">Комментарий<input name="note" maxlength="200" placeholder="Необязательно"></label>
 <output class="full" aria-live="polite"></output></div><p class="muted">Изменится только остаток копилки. Выручка, расходы и налоги останутся прежними.</p>
 <div class="actions"><button type="button" class="btn secondary">Отмена</button><button class="btn" type="submit" disabled>Сохранить</button></div></form>`;
 const form=d.querySelector('form'),el=form.elements,save=d.querySelector('[type=submit]'),result=d.querySelector('output');
 let busy=false;
 function update(){
  const delta=walletDelta(el.mode.value,el.rub.value,before);
  save.disabled=busy||delta===null;
  result.textContent=delta===null?(el.rub.value?'Проверьте сумму и доступный остаток':''):'Станет '+M(before+delta)+' ('+(delta>0?'+':'')+M(delta)+')';
  return delta;
 }
 form.oninput=update;form.onchange=update;
 d.querySelector('[type=button]').onclick=()=>d.close();
 d.onclose=()=>d.remove();
 form.onsubmit=async e=>{
  e.preventDefault();
  const delta=update();if(busy||delta===null||!isManagerRole())return;
  busy=true;save.disabled=true;
  try{await KrugCloudState.adjustWallet({wallet:key,version,id,delta,note:el.note.value.trim()});d.close()}
  catch(err){result.textContent=err.message;busy=false;save.disabled=false}
 };
 document.body.append(d);d.showModal();
});
function debts(l){
 return l.entries.flatMap(({p,o},i)=>o.roles.filter(x=>x.status==='К выплате').map(x=>{
 const key=JSON.stringify([p.id||p.clientId,p.line12||0,x.role]);
 return {key,title:'Аутсорс · '+p.client+' · '+p.service+' · '+x.role,value:x.value};
 })).filter(x=>!state.expenses.some(e=>e.out12===x.key));
}
function outList(l){
 const rows=debts(l);
 return rows.length?'<h3>Выплаты аутсорсу · '+M(rows.reduce((a,x)=>a+x.value,0))+'</h3>'+rows.map(x=>`<p>${E(x.title)} · ${M(x.value)} <button class="btn secondary" data-out12="${E(x.key)}">Выплачено</button></p>`).join(''):'';
}
document.addEventListener('click',e=>{
 const k=e.target.closest('[data-out12]')?.dataset.out12;
 if(!k||!isManagerRole())return;
 const x=debts(ledger()).find(x=>x.key===k);
 if(!x||!confirm(x.title+' · '+M(x.value)+'?')||!confirm('Подтвердить списание из общей копилки?'))return;
 state.expenses.push({id:crypto.randomUUID(),date:todayKey(),out12:k,amount:x.value/100,title:x.title,category:'Прочее',author:currentUser().name,createdAt:new Date().toISOString()});
 saveState();render();
});

function overview(editable=false){
 const l=ledger(),due=l.taxes-l.paid;
 return `<section class="card section"><h2>Остатки на сегодня</h2><div class="k11">${Object.entries(l.balances).map(([k,v])=>editable?`<div class="wallet-item">${financeMetric(F.wallets[k],v/100)}<button class="link-button" data-wallet-edit="${k}" aria-label="Изменить остаток · ${F.wallets[k]}">Изменить</button></div>`:financeMetric(F.wallets[k],v/100)).join('')}${financeMetric('Резерв исполнителей и операционки',l.reserve/100)}${financeMetric('Сертификаты и бонусы',l.cert/100)}${financeMetric('НПД к уплате',due/100,'Начислено '+M(l.taxes)+' · в резерве '+M(Math.max(0,l.held-l.paid))+' · оплачено '+M(l.paid))}</div>
 ${outList(l)}<div class="actions"><button class="btn" data-tax11 ${due<=0?'disabled':''}>Оплатить налог</button><button class="btn secondary" data-wage11>Выдать зарплату</button></div></section>`;
}
let sheetStatus='Синхронизация не проверена',syncing=false,retry=false;
async function sync(){
 if(!isManagerRole())return;
 if(syncing){retry=true;return}
 syncing=true;
 try{
  const response=await fetch('/api/crm-state',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem('krug-crm-session-v1')},body:JSON.stringify({action:'receipts11'})});
  const result=await response.json();
  sheetStatus=result.ok?result.data:'Не удалось обновить таблицу';
 }catch{sheetStatus='Нет подключения к таблице'}
 finally{syncing=false;if(retry){retry=false;sync()}}
 document.querySelectorAll('[data-sheet-status]').forEach(x=>x.textContent=sheetStatus);
}
document.addEventListener('krug:cloud-state',e=>{if(e.detail.direction==='push')sync()});
document.addEventListener('click',e=>{if(e.target.closest('[data-sheet-sync]'))sync()});
function reports(){
 const l=ledger(),range=KrugFinance.periodRange(financePeriod),inside=d=>d>=range.start&&d<=range.end;
 const line=(name,value)=>`<p>${E(name)} · <b>${M(value)}</b></p>`;
 return `<section class="card section"><h2>Распределение по заказам</h2><p data-sheet-status>${E(sheetStatus)}</p><button class="btn secondary" data-sheet-sync>Обновить реестр чеков</button>${financePeriodControl()}${l.entries.filter(({p})=>inside(p.date)).reverse().map(({p,a,o})=>`<details class="sale-completed"><summary>${formatDate(p.date)} · ${E(p.client||'Сертификат')} · ${E(p.service)} · ${M(o.gross)} ${o.review?' · Проверить':''}</summary>
 <p>${E(a.method||p.method||'Уточнить')} · Цена ${money(a.base??p.amount)} · Скидка ${money((a.base??p.amount)-p.amount)} · Чаевые ${M(o.gross-Math.round(p.amount*100))} · НПД ${o.tax===null?'Уточнить':M(o.tax)}</p>
 ${o.roles.map(x=>line(x.role+' · '+(people()[x.id]||x.id||'Уточнить')+' · '+(x.status==='К выплате'&&state.expenses.some(e=>e.out12===JSON.stringify([p.id||p.clientId,p.line12||0,x.role]))?'Выплачено':x.status),x.value)).join('')}
 ${Object.keys(o.shares).map(k=>line(F.wallets[k],o.shares[k])).join('')}</details>`).join('')}
 <h3>Выплаты и налог</h3>${[...state.expenses.filter(e=>e.tax11||e.out12),...state.payouts].filter(p=>inside(p.date)).map(p=>line(formatDate(p.date)+' · '+(p.tax11?'НПД':p.title||p.employee)+' · '+(p.author||''),Math.round(p.amount*100))).join('')}</section>`;
}
function settings(){
 return `<form class="card section" id="rules11"><h2>Финансовая модель</h2><div class="k11">${Object.entries(rules()).map(([k,v])=>k==='operator'?select(k,'Получатель операционки',F.wallets,v):`<label class="sale-field">${labels[k]}<input name="${k}" type="number" step=".01" required min="0" value="${Number(v)}"></label>`).join('')}</div><button class="btn">Сохранить правила</button></form>`;
}
document.addEventListener('submit',e=>{
 if(e.target.id!=='rules11')return;e.preventDefault();if(!canEditSettings())return;
 const r=Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,k==="operator"?v:Number(v)]));
 try{F.validate(r)}catch(err){return alert(err.message)}
 state.rules11=[r];saveState();render();
});
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-tax11],[data-wage11]');
 if(!button||!isManagerRole())return;
 const tax=button.hasAttribute('data-tax11'),l=ledger();
 if(!tax&&!button.dataset.wallet){
 const dialog=document.createElement('dialog');dialog.className='sale-dialog';
 dialog.innerHTML='<form method="dialog"><h3>Выдать зарплату</h3>'+Object.entries(F.wallets).filter(([k])=>k!=='common').map(([k,v])=>`<button class="btn secondary" data-wage11 data-wallet="${k}" ${l.balances[k]<=0?'disabled':''}>${v} · ${M(l.balances[k])}</button>`).join('')+'<button class="btn secondary">Закрыть</button></form>';
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();return;
 }
 const key=button.dataset.wallet;
 if(!tax&&(!F.wallets[key]||key==='common'))return;
 const max=tax?l.taxes-l.paid:l.balances[key];
 if(max<=0)return alert('Нет доступных средств');
 const value=Number(prompt('Сумма, ₽ (доступно '+M(max)+')',String(max/100))?.replace(',','.'));
 const n=Math.round(value*100);
 if(!Number.isSafeInteger(n)||n<=0||n>max)return;
 if(!confirm((tax?'Отметить налог оплаченным':'Выдать из копилки '+F.wallets[key])+' · '+M(n)+'?'))return;
 const row={id:crypto.randomUUID(),date:todayKey(),amount:n/100,author:currentUser().name,createdAt:new Date().toISOString()};
 if(tax)state.expenses.push({...row,tax11:true,category:'Налоги',title:'НПД',comment:'НПД'});
 else state.payouts.push({...row,employee:F.wallets[key],wallet11:key,status:'Выплачено',paidAt:row.date});
 saveState();render();
});
function redemptionForm(f,old){
 const e=f.elements,box=document.createElement('section');
 box.className='cert-lines';box.hidden=true;
 f.querySelector('.sale-body').append(box);
 const list=catalogServices().filter(s=>s.active!==false);
 box.innerHTML='<strong>Услуги сертификата</strong><div data-lines></div><button type="button" class="btn secondary">+ Услуга</button>'+select('extraMethod','Доплата',methods,'Перевод')+'<output></output>';
 const rows=box.querySelector('[data-lines]');
 function update(){
  const delta=Math.round((Number(e.amount.value)-[...rows.children].reduce((n,x)=>n+Number(x.querySelector('[name=linePrice]').value),0))*100)/100;
  box.querySelector('output').textContent=delta<0?'Доплата '+money(-delta):'Бонусы за остаток '+Math.floor(delta);
 }
 function add(){
  const row=document.createElement('div');row.className='k11';
  const opts={'':'Не назначен',...people()};
  row.innerHTML=select('lineService','Услуга',Object.fromEntries(list.map(s=>[s.id,s.name])))+'<label>Часов / единиц<input type="number" name="lineHours" min="1" step=".5" value="1"></label><label>Стоимость всего<input type="number" name="linePrice" min=".01" step=".01"></label>'+select('linePerformer','Исполнитель',opts,'ae')+select('lineGuide','Сопровождение',opts)+select('lineLead','Привлечение',opts)+'<button class="link-button" type="button">Убрать</button>';
  rows.append(row);
  const input=k=>row.querySelector('[name='+k+']');
  function price(){
   const s=serviceById(input('lineService').value),n=Number(input('lineHours').value);
   input('linePrice').value=s?.priceTiers?.find(t=>t.hours===n)?.totalPrice??Number(s?.price||0)*n;
   update();
  }
  input('lineService').onchange=input('lineHours').oninput=price;
  row.querySelector('button').onclick=()=>{row.remove();update()};price();
 }
 box.querySelector('button').onclick=add;
 function toggle(){
  box.hidden=e.saleStatus.value!=='done';
  if(!box.hidden&&!rows.children.length)add();
  if(box.hidden)rows.replaceChildren();
  update();
 }
 e.saleStatus.addEventListener('change',toggle);f.addEventListener('input',update);toggle();
 return payment=>{
  if(payment.saleStatus!=='done')return null;
  let left=Math.round(payment.amount*100),extra=0;
  if(!rows.children.length)throw Error('Добавьте услугу');
  const lines=[...rows.children].map(row=>{
   const get=k=>row.querySelector('[name='+k+']').value;
   const s=serviceById(get('lineService')),n=Math.round(Number(get('linePrice'))*100);
   if(!s||!(n>0)||Number(get('lineHours'))<1||F.model(s)!=='rent'&&!get('linePerformer'))throw Error('Проверьте услугу, стоимость и исполнителя');
   const used=Math.min(left,n),supplement=n-used;left-=used;extra+=supplement;
   const item={serviceId:s.id,service:s.name,hours:Number(get('lineHours')),performer:get('linePerformer'),guide:get('lineGuide'),lead:get('lineLead'),category:'organic',rules:payment.fin11.rules,method:payment.method,company:payment.fin11.company,amount:n/100,supplement:supplement/100};
   item.prepaidTax=F.calculate({...item,amount:used/100}).held+F.calculate({...item,amount:supplement/100,method:e.extraMethod.value,company:false}).held;
   return item;
  });
  if(left%100)throw Error('Остаток должен составлять целое число бонусов');
  payment.redemption={lines,date:todayKey(),points:left/100};
  return extra?{id:'extra-'+payment.id,saleKind:'certExtra',saleStatus:'done',salePaid:true,amount:extra/100,service:'Доплата за сертификат',client:payment.client,clientId:payment.clientId,method:e.extraMethod.value,date:todayKey(),fin11:{rules:payment.fin11.rules,category:'organic',method:e.extraMethod.value}}:null;
 };
}

const originalBudget=renderBudget,originalPayouts=renderPayouts,originalReports=renderReports;
renderBudget=()=>isManagerRole()?overview(true)+walletHistory()+reports():originalBudget();
renderPayouts=()=>isManagerRole()?overview()+reports():originalPayouts();
renderReports=()=>isManagerRole()?reports()+originalReports():originalReports();
renderPayoutSettings=renderDistributionSettings=settings;
window.Studio11={cashState,redemptionForm,fields,terms,overview,reports,settings,ledger,people};
})();
