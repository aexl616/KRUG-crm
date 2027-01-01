/* Remote sales, certificates and tips. Financial records use shared payments. */
(()=>{
'use strict';
const esc=escapeSettingsText;
const remote=s=>!!s&&!['hourly-recording','hourly-rent','svc-work-hour','svc-podcast-record'].includes(s.id)&&s.categoryId!=='rent'&&!/^(запись( подкаста)?|час(ы)? работы|аренда( .*)?)$/i.test(String(s.name||'').trim());
const arrangementMinimum=s=>s?.id==='svc-arrangement'||/^аранжировка$/i.test(s?.name?.trim()||'')?4000:0;
const saleServices=()=>catalogServices().filter(s=>s.active!==false&&remote(s));
const rows=()=>state.payments||[];
const allowed=()=>isManagerRole();
const round=n=>Math.round(Number(n)*100)/100;
const dateOffset=(base,days)=>{const d=new Date(base+'T12:00:00');d.setDate(d.getDate()+days);return Number.isFinite(+d)?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'):'';};
const salesButton='<button class="btn secondary krug-create sale-sidebar-create" type="button" data-krug-sale="new"><span>＋</span> Продажа</button>';
function deliverRemote(id){
 if(!allowed())return;
 const old=rows().find(p=>p.id===id&&p.saleKind==='remote'&&p.saleStatus==='active');
 if(!old)return;
 if(!confirm(`Сдать заказ «${old.service}» для клиента ${old.client||'без имени'} на ${money(old.orderAmount??old.amount)}?\n\nЗаказ перейдёт в «Сданные», исполнителю начислится зарплата.`))return;
 const order={...old,saleStatus:'done',deliveredOn:todayKey(),updatedAt:new Date().toISOString()};
 if(old.legacyBooking)order.legacyBooking={...old.legacyBooking,status:'завершено'};
 const done=KrugFinance.remoteSaleFinance(order,old,state.settings.distribution);
 state.payments=rows().map(p=>p.id===id?done:p);
 saveState();
 render();
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-deliver-remote]');
 if(!button)return;
 e.preventDefault();e.stopImmediatePropagation();
 deliverRemote(button.dataset.deliverRemote);
},true);
function track(kind){
 const list=rows().filter(p=>p.saleKind===kind).sort((a,b)=>kind==='remote'?String(a.deadline).localeCompare(String(b.deadline)):String(b.date).localeCompare(String(a.date)));
 const open=list.filter(p=>!['done','cancelled'].includes(p.saleStatus)),done=list.filter(p=>p.saleStatus==='done'),cancelled=list.filter(p=>p.saleStatus==='cancelled');
 const draw=p=>{
 const row=`<button type="button" class="sale-row" data-krug-sale-edit="${esc(p.id)}"><span><strong>${esc(p.service)} · ${esc(p.client||(kind==='certificate'?'Заполнить позже':'Без клиента'))}</strong><small>${kind==='remote'?'Сдать '+esc(formatDate(p.deadline))+(p.employee?' · '+esc(p.employee):''):'№ '+esc(p.certificateCode||'—')+(p.certificateVisit?' · '+esc(formatDate(p.certificateVisit.date))+' '+esc(p.certificateVisit.time):'')}</small></span><span><strong>${money(p.orderAmount??p.amount)}</strong>${p.saleStatus==='cancelled'?'<small class="muted">Исключено из кассы · '+money(p.orderAmount??p.amount)+'</small>':''}<small class="${kind==='remote'&&!['done','cancelled'].includes(p.saleStatus)&&p.deadline<todayKey()?'sale-overdue':''}">${p.saleStatus==='cancelled'?'Отменён':p.saleStatus==='done'?(kind==='remote'?'Сдано':'Использован'):(kind==='remote'?(p.deadline<todayKey()?'Просрочено':'В работе'):'Активен')}</small></span></button>`;
 if(kind==='certificate'&&p.saleStatus==='active'&&canCreateBooking()){
  const b=certificateBooking(p.id);
  return `<div class="cert-actions">${row}${b?`<button class="btn secondary" data-open-booking="${esc(b.id)}">Запись · ${formatDate(b.date)} ${b.time}</button><button class="btn" data-close-cert="${esc(p.id)}">Закрыть вручную</button>`:`<button class="btn" data-activate-cert="${esc(p.id)}">Активировать</button>`}</div>`;
 }
 if(kind!=='remote'||p.saleStatus!=='active')return row;
 return `<div class="remote-open">${row}<button type="button" class="remote-deliver" data-deliver-remote="${esc(p.id)}" aria-label="Сдать заказ · ${esc(p.service)} · ${esc(p.client)}">Сдать</button></div>`;
 };
 return `<section class="crm-clean-section sale-tracker"><div class="crm-section-head"><div><h2>${kind==='remote'?'Дистанционные заказы':'Сертификаты'}</h2><p>${open.length} ${kind==='remote'?'в работе':'активных'}</p></div></div>${open.map(draw).join('')||'<p class="muted">Пока нет активных.</p>'}${done.length?`<details class="sale-completed"><summary>${kind==='remote'?'Сданные':'Использованные'} · ${done.length}</summary>${done.map(draw).join('')}</details>`:''}${cancelled.length?`<details class="sale-completed"><summary>Отменённые · ${cancelled.length}</summary>${cancelled.map(draw).join('')}</details>`:''}</section>`;
}
const sidebarBase=renderSidebar;renderSidebar=function(){const html=sidebarBase();return allowed()?html.replace(/(<button[^>]*class="btn krug-create"[^>]*>[\s\S]*?<\/button>)/,'$1'+salesButton):html;};
const mobileTabsBase=renderMobileTabs;renderMobileTabs=function(){const html=mobileTabsBase();return allowed()?html.replace(/(<dialog[^>]*krug-more-menu[^>]*>[\s\S]*?<nav>)/,'$1'+salesButton):html;};
const dash=renderDashboard;renderDashboard=function(){const html=dash();if(!allowed())return html;return html+`<div class="sale-trackers">${track('remote')}${track('certificate')}</div>`;};
function certificateBooking(id){
 return state.bookings.find(b=>b.redeemId===id&&b.status!=='отменено');
}
function closeCertificate(id){
 const b=certificateBooking(id);
 if(!b||!allowed()||!canEditBooking(b)||b.status==='завершено')return;
 dialog('certificate',id);
 const f=document.querySelector('#krugSaleDialog form');
 if(!f)return;
 const e=f.elements;
 const client=state.clients.find(c=>c.id===b.clientId);
 if(client){
  e.clientId.value=client.id;e.certName.value=client.name;e.certTelegram.value=client.telegram||'';
  e.clientId.dispatchEvent(new Event('change'));
 }
 e.saleStatus.value='done';e.saleStatus.dispatchEvent(new Event('change'));
 e.lineService.value=b.serviceId;e.lineHours.value=bookingDurationMinutes(b)/60;
 e.linePrice.value=b.amount;
 e.linePerformer.value=Krug11.partner(b.employeeId,b.employee)||'';
 e.linePrice.dispatchEvent(new Event('input',{bubbles:true}));
 f.querySelector('#sale-title').textContent='Закрыть запись по сертификату';
}
window.closeCertificateBooking=closeCertificate;
document.addEventListener('click',event=>{
 const btn=event.target.closest('[data-activate-cert],[data-close-cert]');
 if(!btn||!allowed()||!canCreateBooking())return;
 if(btn.dataset.closeCert)return closeCertificate(btn.dataset.closeCert);
 const p=rows().find(x=>x.id===btn.dataset.activateCert&&x.saleKind==='certificate'&&x.saleStatus==='active');
 if(!p||certificateBooking(p.id))return;
 const client=state.clients.find(c=>c.id===p.clientId),v=p.certificateVisit;
 editingBookingId=null;selectedBookingId=null;
 bookingSlotDraft={redeemId:p.id,clientId:client?.id||'',client:client?.name||p.client||'',telegram:client?.telegram||'',phone:client?.phone||'',date:v?.date||todayKey(),time:v?.time||'12:00',duration:v?.hours?v.hours+' ч':undefined,status:'подтверждено',comment:'Сертификат № '+p.certificateCode};
 bookingModalOpen=true;render();
 const duration=document.querySelector('#bookingDurationInput');
 if(duration&&v?.hours){
  const choice=Array.from(duration.options||[]).find(o=>bookingDurationMinutes({duration:o.value})===v.hours*60);
  if(choice){duration.value=choice.value;duration.dispatchEvent(new Event('change',{bubbles:true}));}
 }
},true);
// Status is derived from completed studio sessions; never from future bookings, tips or online orders.
function withAutoClientStatuses(fn){
 const prior=state.clients;
 const today=todayKey(),byId=new Map();
 for(const b of state.bookings||[]){
  if(!b.clientId||b.status!=='завершено')continue;
  if(!byId.has(b.clientId))byId.set(b.clientId,[]);
  byId.get(b.clientId).push(b);
 }
 state.clients=(prior||[]).map(c=>{
  const ids=new Set([c.id,c.miniAppClientId?'miniapp-client-'+c.miniAppClientId:null].filter(Boolean));
  const history=Array.from(ids).flatMap(id=>byId.get(id)||[]);
  const meta=KrugFinance.classifyClient(c,history,today);
  return {...c,status:meta.status,lastVisit132:meta.lastVisit,tags:c.status==='Проблемный'?[...new Set([...(c.tags||[]),'проблемный'])]:c.tags};
 });
 try{return fn();}finally{state.clients=prior;}
}
const clientStatsBase=clientStats;clientStats=function(v){const stats=clientStatsBase(v);const c=findClient(v);if(!c)return stats;const m=KrugFinance.classifyClient(c,state.bookings,todayKey());return {...stats,lastBookingDate:m.lastVisit,daysSinceLast:m.daysSinceLast};};
const clientsBase=renderClients;renderClients=function(...args){return withAutoClientStatuses(()=>clientsBase.apply(this,args)).replace(/<option[^>]*>Проблемный<\/option>/g,'');};
const clientDetail=renderClientDetail;renderClientDetail=function(v){const c=findClient(v),meta=c?KrugFinance.classifyClient(c,state.bookings,todayKey()):null;let html=withAutoClientStatuses(()=>clientDetail(v));
 if(meta)html=html.replace(/<label>Статус<select name="status">[\s\S]*?<\/select><\/label>/,'<div class="field"><label>Автоматический статус</label><strong>'+esc(meta.status)+'</strong><span class="field-note">По завершённым визитам.</span></div>');
 if(meta&&allowed())html=html.replace('<div class="krug-client-summary">','<div class="krug-client-summary"><div><span>Визитов за 90 дней</span><strong>'+meta.days90+'</strong></div><div><span>Средний чек за 90 дней</span><strong>'+money(meta.averageCheck)+'</strong></div>');
 return allowed()&&c?html.replace('<div class="krug-client-summary">','<div class="krug-client-summary"><div><span>Бонусы</span><strong>'+Number(c.loyaltyBalance||0).toLocaleString('ru-RU')+'</strong></div>'):html;};
function paidTip(id){
 return id&&allowed()?rows().find(t=>t.tipBookingId===id&&t.salePaid!==false&&t.saleStatus!=='cancelled'&&Number(t.amount)>0):null;
}
function sessionSales(id){
 return id&&allowed()?rows().filter(p=>p.sessionBookingId===id&&['remote','certificate'].includes(p.saleKind)&&p.salePaid!==false&&p.saleStatus!=='cancelled'):[];
}
function paymentBreakdown(base,tip,sales=[]){
 const total=Number(base)+Number(tip?.amount||0)+sales.reduce((sum,p)=>sum+Number(p.amount),0);
 const extras=sales.map(p=>`<span>Продажа · ${esc(p.service)} +${money(p.amount)}</span>`).join('');
 return `<span class="payment-breakdown"><span>Услуга ${money(base)}</span>${extras}${tip?`<span>Чаевые +${money(tip.amount)}</span>`:""}<strong>Итого ${money(KrugFinance.amount(total))}</strong></span>`;
}
const pay=renderPayments;
renderPayments=function(){
 const html=pay(),payment=rows().find(p=>p.id===editingPaymentId),tip=paidTip(payment?.bookingId),sales=sessionSales(payment?.bookingId);
 if(!allowed())return html;
 const marker='<form id="paymentForm" class="form-grid">';
 return html.replace(marker,marker+`<div class="field full" data-payment-tip ${tip||sales.length?'':'hidden'}>${tip||sales.length?paymentBreakdown(payment.amount,tip,sales):''}</div>`);
};
function refreshPaymentTip(e){
 const form=e.target.form;
 if(form?.id!=='paymentForm')return;
 const box=form.querySelector('[data-payment-tip]');
 if(!box)return;
 const tip=paidTip(form.elements.bookingId.value);
 const sales=sessionSales(form.elements.bookingId.value);
 box.hidden=!tip&&!sales.length;
 box.innerHTML=!box.hidden?paymentBreakdown(form.elements.amount.value||0,tip,sales):'';
}
document.addEventListener('input',refreshPaymentTip);
document.addEventListener('change',refreshPaymentTip);
const paymentFilter=filteredPayments;filteredPayments=function(){return paymentFilter().filter(p=>p.salePaid!==false);};
const payRow=renderPaymentRow;renderPaymentRow=function(p,index,visible){
 let html=payRow(p.saleKind==='certificate'&&!p.clientId?{...p,client:'Заполнить позже'}:p);
 const tip=paidTip(p.bookingId);
 const sales=sessionSales(p.bookingId);
 if(p.sessionBookingId&&sessionSales(p.sessionBookingId).includes(p)&&visible?.includes(paymentForBooking(p.sessionBookingId))&&paymentForBooking(p.sessionBookingId)?.bookingId===p.sessionBookingId)return '';
 if((tip||sales.length)&&paymentForBooking(p.bookingId)?.id===p.id){
  const links=sales.map(s=>`<button type="button" class="link-button" data-krug-sale-edit="${esc(s.id)}">${esc(s.service)} · ${esc(s.method||'')}</button>`).join('');
  html=html.replace('<div class="row-actions">',links+'<div class="row-actions">');
  return html.replace('<td><strong>'+money(Number(p.amount))+'</strong></td>','<td>'+paymentBreakdown(p.amount,tip,sales)+'</td>');
 }
 if(p.tipBookingId){
  const linked=paymentForBooking(p.tipBookingId);
  if(linked?.bookingId===p.tipBookingId&&visible?.includes(linked)&&paidTip(p.tipBookingId)?.id===p.id)return '';
  return html.replace('ручной доход','Чаевые за запись').replace(/data-edit="[^"]*"/g,'data-open-booking="'+esc(p.tipBookingId)+'"').replace(/<button[^>]*data-delete="[^"]+"[^>]*>[\s\S]*?<\/button>/g,'');
 }
 return p.saleKind?html.replace(/data-edit="[^"]*"/g,'data-krug-sale-edit="'+esc(p.id)+'"'):html;};
function saleTag(b){
 if(!allowed()||!b)return '';
 const items=sessionSales(b.id);
 if(b.clientId)items.push(...rows().filter(p=>!p.sessionBookingId&&p.saleKind==='remote'&&p.salePaid!==false&&p.saleStatus!=='cancelled'&&p.clientId===b.clientId&&(p.orderDate||p.date)===b.date));
 if(!items.length)return '';
 const text='↗ Продажа · '+items.map(p=>esc(p.service)+' '+money(p.amount)).join(' · ');
 return `<span class="sale-cal-tag" title="${text}">${text}</span>`;
}
function tipText(total,pct){
 return 'Учитываются в приходе заказа';
}
function tipBadge(b,compact=false){
 const t=b?.bookingTip;
 if(!allowed()||!(t?.amount>0)||['отменено','не пришел','не пришёл'].includes(b.status))return '';
 const label=`Чаевые +${money(t.amount)}${b.status==='завершено'?'':' при завершении'}`;
 const title=esc(label+' · '+tipText(t.amount,t.employeePercent));
 return `<small class="schedule-tip" title="${title}" aria-label="${title}">${compact?'+'+money(t.amount):label}</small>`;
}
const tipCardBase=renderBookingCard;
renderBookingCard=function(b){
 const marker='</span><span class="crm-booking-service">';
 return tipCardBase(b).replace(marker,tipBadge(b)+saleTag(b)+marker);
};
const tipDetailsBase=renderBookingDetailsPanel;
renderBookingDetailsPanel=function(){
 const html=tipDetailsBase();
 if(!allowed()||selectedStudioBlockId)return html;
 const b=state.bookings.find(item=>item.id===selectedBookingId),badge=tipBadge(b);
 const marker='<div class="krug-booking-facts">';
 const tip=paidTip(b?.id),sales=sessionSales(b?.id),payment=(tip||sales.length)&&paymentForBooking(b.id);
 if(payment&&html.includes('data-open-payment="'+payment.id+'"')){
  return html.replace('data-open-payment="'+payment.id+'">'+money(payment.amount)+'</button>',`data-open-payment="${payment.id}">${paymentBreakdown(payment.amount,tip,sales)}</button>${tip?`<small class="schedule-tip">${tipText(tip.amount,tip.tipPercent)}</small>`:''}`);
 }
 return badge?html.replace(marker,marker+`<div class="full">${badge}<strong>${tipText(b.bookingTip.amount,b.bookingTip.employeePercent)}</strong></div>`):html;
};
const listBase=renderBookings;
const archivePageSize=40;
function archiveRows(done,offset){
 const end=offset+archivePageSize;
 return done.slice(offset,end).map(renderBookingCard).join('')+
   (end<done.length?'<button type="button" class="btn secondary" data-more-completed="'+end+'">Показать ещё · '+Math.min(done.length-end,archivePageSize)+'</button>':'');
}
function completedRows(rows){
 return rows.filter(b=>b.status==='завершено').sort((a,b)=>
   (b.date+' '+b.time).localeCompare(a.date+' '+a.time));
}
function bookingRows(rows){
 const done=completedRows(rows);
 const active=rows.filter(b=>b.status!=='завершено').map(renderBookingCard).join('');
 if(!done.length)return active;
 const open=bookingStatusFilter==='завершено'||!!bookingSearchFilter.trim();
 const lazy=!open&&done.length>archivePageSize;
 return active+'<details class="sale-completed booking-completed" '+(open?'open':'')+(lazy?' data-archive-lazy':'')+'><summary>Завершённые · '+done.length+'</summary>'+
   (lazy?'':archiveRows(done,0))+'</details>';
}
renderBookings=()=>listBase(bookingRows);
function appendArchive(container,offset){
 const template=document.createElement('template');
 template.innerHTML=archiveRows(completedRows(filteredBookings()),offset);
 bindResultActions(template.content);
 container.append(template.content);
}
document.addEventListener('toggle',event=>{
 const archive=event.target;
 if(archive.open&&archive.isConnected&&archive.hasAttribute('data-archive-lazy')){
   archive.removeAttribute('data-archive-lazy');
   appendArchive(archive,0);
 }
},true);
document.addEventListener('click',event=>{
 const more=event.target.closest('[data-more-completed]');
 if(!more)return;
 const archive=more.parentElement,offset=Number(more.dataset.moreCompleted);
 const previous=more.previousElementSibling;
 more.remove();appendArchive(archive,offset);
 previous.nextElementSibling?.focus({preventScroll:true});
});
const oldFiltered=filteredBookings;filteredBookings=function(){const now=Date.now();return oldFiltered().sort((a,b)=>{const x=+new Date(a.date+'T'+a.time),y=+new Date(b.date+'T'+b.time);return (x>=now?0:1)-(y>=now?0:1)||(x>=now?x-y:y-x);});};
const cal=renderCalendarBooking;renderCalendarBooking=function(b){let html=cal(b);
 const badge=tipBadge(b,true);
 if(badge)html=html.replace('<strong>','<strong class="tip-heading"><span>').replace('</strong>','</span>'+badge+'</strong>');
 const tag=saleTag(b);
 return tag?html.replace('</strong>','</strong>'+tag):html;};
// Filter only booking selectors, not payment or settings catalogs.
const allCatalog=catalogServices,allGroups=catalogGroups;
function bookingOnly(fn){return function(...args){const services=allCatalog();const existing=state.bookings.find(b=>b.id===editingBookingId);const filtered=services.filter(s=>!remote(s)||s.id===existing?.serviceId);catalogServices=()=>filtered;catalogGroups=()=>allGroups().filter(g=>filtered.some(s=>s.categoryId===g.id));try{return fn.apply(this,args);}finally{catalogServices=allCatalog;catalogGroups=allGroups;}};}
function availableExtras(){
 return allCatalog().filter(s=>s.active!==false&&!remote(s)&&!isMixService(s));
}
function extraRow(line={}){
 const services=availableExtras();
 if(line.serviceId&&!services.some(x=>x.id===line.serviceId))return `<div class="extra-row"><span>${esc(line.service)} · недоступна</span><button type="button" class="link-button" data-extra-remove>Убрать</button></div>`;
 const s=services.find(x=>x.id===line.serviceId)||services[0];
 if(!s)return '';
 const hourly=s.pricingType==='hourly';
 const hours=hourly?bookingDurationMinutes(line)/60:1;
 return `<div class="extra-row"><label>Услуга<select data-extra-service>${services.map(x=>`<option value="${esc(x.id)}" ${x.id===s.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>
 <label>Длительность${hourly?`<select data-extra-hours>${Array.from({length:s.extraHourPrice!=null?24:8},(_,i)=>`<option value="${i+1}" ${hours===i+1?'selected':''}>${i+1} ч</option>`).join('')}</select>`:`<span>${esc(s.duration)}</span>`}</label>
 <label>Цена, ₽<input type="number" min="0" step=".01" data-extra-sum ${hourly||serviceFieldLocks(s).price?'readonly':''} value="${Number(line.base??s.price??0)}"></label><button type="button" class="link-button" data-extra-remove aria-label="Убрать услугу">✕</button></div>`;
}
function extraForm(b){
 if(!availableExtras().length&&!b?.studioLines?.length)return '';
 return `<div class="field full studio-extras"><div data-extra-list>${(b?.studioLines||[]).slice(1).map(extraRow).join('')}</div><button type="button" class="link-button" data-extra-add>+ Услуга студии</button><input type="hidden" name="extraStudio" value="${esc(JSON.stringify((b?.studioLines||[]).slice(1)))}"><strong data-extra-total>${b?.studioLines?.length?'Всего '+esc(b.duration)+' · '+money(b.amount):''}</strong></div>`;
}
function extraQuote(item,old){
 const s=serviceById(item.serviceId);
 if(!s||remote(s)||s.active===false)throw Error('Проверьте дополнительную услугу');
 const hourly=s.pricingType==='hourly',h=Number(item.hours);
 const duration=hourly?hourlyDurationLabel(h):s.duration;
 const same=old?.serviceId===s.id&&old.duration===duration;
 const base=hourly?(same?old.base:calculateHourlyServicePrice(s,h).totalPrice):serviceFieldLocks(s).price?(same?old.base:s.price):Number(item.base);
 if(!duration||!Number.isFinite(Number(base))||base<0||base>10000000)throw Error('Проверьте тариф услуги');
 return {serviceId:s.id,service:s.name,duration,base:Number(base)};
}
function updateExtras(f){
 const root=f?.querySelector('.studio-extras');if(!root)return;
 const e=f.elements,old=state.bookings.find(b=>b.id===e.id?.value);
 try{
 const items=[...root.querySelectorAll('.extra-row')].map((row,i)=>{
 const amount=row.querySelector('[data-extra-sum]');if(!amount)throw Error('Уберите недоступную услугу');
 const item={serviceId:row.querySelector('select').value,hours:row.querySelector('[data-extra-hours]')?.value||1,base:amount.value};
 const q=extraQuote(item,old?.studioLines?.[i+1]);if(amount.readOnly)amount.value=q.base;
 return {...q,hours:item.hours};
 });
 e.extraStudio.value=JSON.stringify(items);
 const total=items.reduce((a,x)=>a+bookingDurationMinutes(x),Number(e.actualMinutes?.value)||bookingDurationMinutes({duration:e.duration.value}));
 const base=items.reduce((a,x)=>a+x.base,Number(e.actualPrice?.value||e.amount.value));
 const amount=Studio11.terms(Object.fromEntries(new FormData(f)),old,base).amount+Number(e.bookingTipAmount?.value||0);
 root.querySelector('[data-extra-total]').textContent=items.length?'Всего '+(total/60).toLocaleString('ru-RU')+' ч · '+money(amount):'';
 const hint=f.querySelector('[data-fin11] output');if(hint)hint.hidden=!!items.length;
 if(items.length&&e.pay11?.value){
 const d=Object.fromEntries(new FormData(f)),a=Studio11.terms(d,old,base),out={};
 for(const [i,x] of [{serviceId:d.serviceId,service:serviceById(d.serviceId)?.name,duration:d.duration,base:Number(d.amount)},...items].entries()){
 const o=Krug11.calculate({...a,...x,amount:base?a.amount*x.base/base:0,tip:i?0:d.bookingTipAmount,performer:a.artist12||d.employeeId,hours:bookingDurationMinutes(x)/60});
 for(const r of o.roles)if(r.id==='out')out[r.role]=(out[r.role]||0)+r.value;
 }
 for(const [k,v] of Object.entries(out))root.querySelector('[data-extra-total]').textContent+=' · Аутсорс '+k+' '+money(v/100);
 }
 if(f.id==='bookingModalForm')updateBookingConflictWarning();
 }catch(err){root.querySelector('[data-extra-total]').textContent=err.message;e.extraStudio.value='invalid'}
}
document.addEventListener('click',ev=>{
 const btn=ev.target.closest?.('[data-extra-add],[data-extra-remove]');if(!btn)return;
 const f=btn.form;
 if(btn.hasAttribute('data-extra-add'))f.querySelector('[data-extra-list]').insertAdjacentHTML('beforeend',extraRow());
 else btn.closest('.extra-row').remove();
 updateExtras(f);
});
for(const event of ['change','input'])document.addEventListener(event,ev=>{
 const el=ev.target,f=el.form;if(!f?.elements?.extraStudio)return;
 if(event==='change'&&el.matches('[data-extra-service]'))el.closest('.extra-row').outerHTML=extraRow({serviceId:el.value});
 queueMicrotask(()=>updateExtras(f));
},true);
document.addEventListener('submit',ev=>{if(ev.target.elements?.extraStudio)updateExtras(ev.target)},true);
function applyExtras(data,old,result){
 if(!data.extraStudio)return;
 if(data.extraStudio==='invalid')throw Error('Проверьте дополнительные услуги');
 const extras=JSON.parse(data.extraStudio).map((x,i)=>extraQuote(x,old?.studioLines?.[i+1]));
 if(!extras.length){delete result.studioLines;return}
 const first={serviceId:result.serviceId,service:result.service,duration:result.duration,base:result.fin11?.base??Number(result.amount)};
 const lines=[first,...extras];
 const minutes=lines.reduce((n,x)=>n+bookingDurationMinutes(x),0);
 if(minutes>1440)throw Error('Сессия не может быть длиннее суток');
 const base=lines.reduce((n,x)=>n+Math.round(x.base*100),0)/100;
 const a=Studio11.terms(data,old,base);
 let sum=0;
 for(const [i,x] of lines.entries()){
  const cents=(base?Math.round(lines.slice(0,i+1).reduce((n,l)=>n+l.base,0)/base*a.amount*100):0)-sum;
  x.amount=cents/100;sum+=cents;
 }
 result.studioLines=lines;result.duration=minutes%60?minutes+' мин':hourlyDurationLabel(minutes/60);result.amount=a.amount;result.fin11=a;
 result.service=result.serviceName=lines.map(x=>x.service).join(' + ');
}

function withTipForm(fn){return function(...args){
 let html=fn.apply(this,args);
 const current=state.bookings.find(b=>b.id===editingBookingId);
 if(!current||sessionPhase(current)==='before')html=html.replace(/<select name="status">[\s\S]*?<\/select>/,part=>part.replace(/<option value="(?:в процессе|завершено|отменено)"[^>]*>[^<]*<\/option>/g,''));
 if(!allowed()||args[0]?.saleKind==='remote')return html;
 const old=state.bookings.find(b=>b.id===editingBookingId)?.bookingTip||{};
 const fields=extraForm(current)+Studio11.fields(current||{},false,true)+`<details hidden class="field full booking-tip-fields" ${old.amount?'open':''}><summary>Чаевые</summary><label>Сумма, ₽<input type="number" min="0" max="1000000" step="0.01" disabled name="bookingTipAmount" value="${Number(old.amount)||0}"></label></details>`;
 return html.replace(/(<div class="field full">\s*<label>Комментарий<\/label>)/,fields+'$1');
};}
renderBookingModal=withTipForm(bookingOnly(renderBookingModal));renderBookingForm=withTipForm(bookingOnly(renderBookingForm));
function syncBookingTipPayments(){
 if(!allowed())return;
 const tips=new Map(),paid=new Set();
 for(const p of rows()){
  if(p.tipBookingId&&!tips.has(p.tipBookingId))tips.set(p.tipBookingId,p);
  if(p.bookingId)paid.add(p.bookingId);
 }
 for(const b of state.bookings||[]){
  if(!b.id)continue;
  const existing=tips.get(b.id),t=b.bookingTip;
  if(b.status!=='завершено'&&paid.has(b.id)){
   state.payments=rows().filter(p=>p.bookingId!==b.id);
   b.paymentCreated=false;b.paymentId='';
  }
  if(!t&&!existing)continue;
  if(b.status!=='завершено'||!t||Number(t.amount)<=0){if(existing)state.payments=rows().filter(p=>p.tipBookingId!==b.id);continue;}
  const payment=KrugFinance.bookingTipPayment(b,existing,state.settings.distribution);
  if(existing)state.payments=rows().map(p=>p.tipBookingId===b.id?payment:p);else state.payments.push(payment);
 }
}
if(typeof window!=="undefined")window.KrugPrepareTips=syncBookingTipPayments;
const saleSave=saveState;saveState=function(...args){syncBookingTipPayments();return saleSave.apply(this,args);};
const buildBooking=bookingFromForm;bookingFromForm=function(data){const s=serviceById(data.serviceId)||serviceByName(data.service),old=state.bookings.find(b=>b.id===data.id);if(remote(s)&&old?.serviceId!==s.id)throw Error('Дистанционные услуги оформляются через «Продажа», не через расписание.');
 const minimum=old&&data.outcome&&data.outcome!=='absent'?KrugHourly.minimumHourlySettlement(s,data.actualMinutes,old,bookingDurationMinutes(old)/60):null;
 const result=buildBooking(minimum?{...data,duration:minimum.duration}:data);
 const certId=old?.redeemId||(!data.id&&typeof bookingSlotDraft!=='undefined'&&bookingSlotDraft?.redeemId);
 if(certId){
  const cert=rows().find(p=>p.id===certId&&p.saleKind==='certificate'&&p.saleStatus==='active');
  const linked=certificateBooking(certId);
  if(!cert||linked&&linked.id!==result.id)throw Error('Сертификат уже использован или привязан к другой записи.');
  if(result.status==='завершено')throw Error('Закройте запись через сертификат на странице «Обзор».');
  result.redeemId=certId;
 }
 if(minimum){Object.assign(result,minimum);}
 else if(old&&data.outcome&&data.actualMinutes&&data.actualPrice){
 result.duration=Number(data.actualMinutes)+' мин';result.amount=round(data.actualPrice);result.pricingSource='actual';result.pricingType='manual';result.appliedTierHours=null;delete result.actualDurationMinutes;delete result.billableMinutes;
 }
 if(data.outcome)result.sessionOutcome=data.outcome;
 if(allowed()&&data.category11){
  if(result.status==='завершено'&&!data.pay11&&!old?.fin11?.method)throw Error('Закройте сессию с выбором оплаты');
  const base=!old?.studioLines&&old?.fin11&&Number(result.amount)===old.amount&&Number(data.amount)===old.amount?old.fin11.base:result.amount;
  result.fin11=Studio11.terms(data,old,base);
  result.amount=result.fin11.amount;
 }
 if(data.extraStudio)applyExtras(data,old,result);
 else if(old?.studioLines?.length)throw Error('Для изменения составной записи откройте её с правами администратора');
 if(allowed()&&result.fin11?.artist12&&result.status==='завершено'){
  const key=result.fin11.artist12;
  const person=state.users.find(u=>u.active!==false&&Krug11.partner(u.id,u.name)===key);
  result.employeeId=person?.id||key;
  result.employee=result.employeeName=key==='out'?'Аутсорс':Krug11.wallets[key];
 }
 if(allowed()&&data.bookingTipAmount!==undefined){
 const amt=round(data.bookingTipAmount||0),percent=0;
 if(!Number.isFinite(amt)||amt<0||amt>1000000||!Number.isInteger(percent)||percent<0||percent>100||amt>0&&percent>0&&!result.employeeId)throw Error('Проверьте сумму чаевых и процент сотрудника.');
 const {studio}=KrugFinance.tipSplit(amt,percent);
 const oldTip=old?.bookingTip;
 result.bookingTip={amount:amt,employeePercent:percent,distributionSnapshot:oldTip?.distributionSnapshot&&Number(oldTip.amount)===amt&&Number(oldTip.employeePercent)===percent&&old.serviceCategoryId===result.serviceCategoryId&&Number(oldTip.distributionSnapshot.amount)===studio?oldTip.distributionSnapshot:KrugFinance.tipAllocation(result,studio,state.settings.distribution)};
 }
 if(result.fin11&&result.status==='завершено'){
  for(const [i,x] of (result.studioLines||[result]).entries())if(Krug11.calculate({...result.fin11,...x,hours:bookingDurationMinutes(x)/60,tip:i?0:result.bookingTip?.amount}).left<0)throw Error('Стоимость услуги не покрывает обязательные выплаты');
 }
 return result;};
document.addEventListener('change',e=>{const el=e.target;if(!el.matches('#bookingCategorySelect,#categorySelect')||!el.closest('#bookingModalForm,#bookingForm'))return;e.stopImmediatePropagation();const form=el.form,select=form.elements.serviceId,options=allCatalog().filter(s=>s.active!==false&&!remote(s)&&s.categoryId===el.value);select.innerHTML=options.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');if(options[0]){applyBookingServiceFields(options[0],form);if(typeof updateBookingConflictWarning==='function')updateBookingConflictWarning();}},true);
const scheduleWithBookings=renderBookings;
renderBookings=function(){
 const html=scheduleWithBookings();
 if(!allowed())return html;
 const query=bookingSearchFilter.trim().toLowerCase();
 const visits=(state.studioBlocks||[]).filter(b=>b.certificateId&&isActiveStudioBlock(b))
  .map(block=>({block,p:rows().find(p=>p.id===block.certificateId)}))
  .filter(({block,p})=>p&&(!query||[block.title,p.client,p.certificateCode].join(' ').toLowerCase().includes(query)))
  .sort((a,b)=>studioTimestamp(a.block.date,a.block.time)-studioTimestamp(b.block.date,b.block.time));
 if(!visits.length)return html;
 const list=visits.map(({block,p})=>`<button class="sale-row" type="button" data-krug-sale-edit="${esc(p.id)}"><span><strong>${formatDate(block.date)} · ${eventTimeRange(block)}</strong><small>${esc(p.client||'Клиент пока не указан')}</small></span><span>№ ${esc(p.certificateCode)}</span></button>`).join('');
 const marker='<div class="crm-booking-list">';
 return html.replace(marker,`<details class="sale-completed" open><summary>Визиты по сертификатам · ${visits.length}</summary>${list}</details>`+marker);
};
window.openSessionSale=b=>{
 const form=document.querySelector('#bookingModalForm');
 if(!form||!form.reportValidity())return;
 if(form.elements.outcome.value==='absent')return alert('При неявке продажа недоступна.');
 dialog('remote','',b);
};
function certificateFields(old){
 const visit=old?.certificateVisit;
 return `
 <p data-cert-later hidden class="sale-note">Укажите клиента, когда будете отмечать сертификат использованным.</p>
 <div class="cert-visit"><label class="sale-field">Дата визита · необязательно<input name="visitDate" type="date" value="${esc(visit?.date||'')}"></label>
 <div data-cert-time class="sale-grid" hidden><label class="sale-field">Начало<input type="time" name="visitTime" value="${esc(visit?.time||'')}"></label>
 <label class="sale-field">Длительность, ч<input type="number" name="visitHours" min="1" max="24" step="0.5" value="${Number(visit?.hours)||1}"></label></div>
 <button type="button" class="link-button" data-cert-clear hidden>Убрать бронь</button></div>`;
}
function bindCertificate(f){
 const e=f.elements,clear=f.querySelector('[data-cert-clear]');
 function update(){
  const done=e.saleStatus.value==='done',later=e.clientId.querySelector('[value="__later"]');
  later.disabled=done;
  if(done&&later.selected){e.clientId.value='';e.clientId.focus();}
  f.querySelector('.cert-visit').hidden=done;
 e.visitDate.disabled=done;
 const create=e.clientId.value==='__new',scheduled=!done&&!!e.visitDate.value;
  e.certName.required=!later.selected;
  e.certName.disabled=e.certTelegram.disabled=later.selected;
  f.querySelector('[data-sale-later]').hidden=done;
  f.querySelector('[data-sale-later]').textContent=later.selected?'Указать клиента':'Заполнить позже';
  f.querySelector('[data-cert-later]').hidden=e.clientId.value!=='__later';
  f.querySelector('[data-cert-time]').hidden=clear.hidden=!scheduled;
  e.visitTime.required=e.visitHours.required=scheduled;
  e.visitTime.disabled=e.visitHours.disabled=!scheduled;
 }
 clear.onclick=()=>{e.visitDate.value='';update();};
 for(const field of [e.clientId,e.saleStatus,e.visitDate])field.addEventListener('change',update);
 update();
}
function prepareCertificate(data,payment,old){
 let profile=null,block=null;
 if(data.clientId==='__new'){
  profile=newSaleClient(data,payment.updatedAt);
  payment.clientId=profile.id;payment.client=profile.name;
 }else if(data.clientId==='__later'&&payment.saleStatus==='active'){
  payment.clientId='';payment.client='';
 }else if(!payment.clientId)throw Error('Выберите или создайте клиента для сертификата.');
 const visit=payment.saleStatus==='done'?old?.certificateVisit||null:data.visitDate?{date:data.visitDate,time:data.visitTime,hours:Number(data.visitHours)}:null;
 payment.certificateVisit=visit;
 const id='cert-'+payment.id;
 if(visit&&payment.saleStatus==='active'){
  if(!hasValidEventTime(visit)||!KrugFinance.validDate(visit.date)||visit.hours<1||visit.hours>24||!Number.isInteger(visit.hours*2))throw Error('Проверьте дату, время и длительность визита.');
  const start=studioTimestamp(visit.date,visit.time);
  if(!Number.isFinite(start)||start<Date.now()&&!(old?.saleStatus==='active'&&old.certificateVisit?.date===visit.date&&old.certificateVisit.time===visit.time))throw Error('Выберите будущее время визита.');
  const existing=(state.studioBlocks||[]).find(b=>b.id===id);
  block={id,certificateId:payment.id,date:visit.date,time:visit.time,duration:visit.hours*60+' мин',type:'Другое',title:'Сертификат № '+payment.certificateCode,status:'active',createdAt:existing?.createdAt||payment.updatedAt,updatedAt:payment.updatedAt};
  if(studioConflictsForBlock(block,id).length)throw Error('Это время занято. Выберите другой интервал для сертификата.');
 }
 return ()=>{
  if(profile&&!state.clients.some(c=>c.id===profile.id))state.clients.push(profile);
  state.studioBlocks=(state.studioBlocks||[]).filter(b=>b.id!==id);
  if(block)state.studioBlocks.push(block);
 };
}
function newSaleClient(data,createdAt){
  const name=data.certName.trim(),phone='',telegram=data.certTelegram.trim().replace(/^@/,'');
  if(!name||/[<>]/.test(name+phone)||telegram&&!/^[a-zA-Z0-9_]{1,32}$/.test(telegram))throw Error('Проверьте имя и Telegram клиента.');
  const existing=KrugClientPicker.match(state.clients,'',name,telegram);if(existing)throw Error('Клиент уже есть в базе. Выберите его из списка.');
  return {id:crypto.randomUUID(),name,phone,telegram:telegram?'@'+telegram:'',tags:[],status:'Новый',notes:'',comment:'',createdAt};
}
function dialog(kind='remote',id='',session=null,draft={}){
 if(!allowed())return;document.querySelector('#krugSaleDialog')?.remove();
 const old=rows().find(p=>p.id===id);if(old)kind=old.saleKind;
 if(old?.redemption||old?.saleKind==='certExtra')return alert('Сертификат уже использован. Расчёт доступен в отчётах.');
 const d=document.createElement('dialog');d.id='krugSaleDialog';d.className='card sale-dialog';d.setAttribute('aria-labelledby','sale-title');
 const clients=(state.clients||[]).filter(c=>c.id&&!c.crmRemovedAt),employees=[...(state.users||[]).filter(u=>u.active!==false),{id:'out',name:'Аутсорс'}];
 const services=saleServices();if(old?.saleKind==='remote'&&!services.some(s=>s.id===old.serviceId))services.push({id:old.serviceId,name:old.service,price:old.orderAmount??old.amount});
 const date=old?.orderDate||old?.date||draft.date||session?.date||todayKey();const selected=old?.serviceId||services[0]?.id||'';
 const opts=(arr,val,lab,sel)=>arr.map(x=>`<option value="${esc(val(x))}" ${val(x)===sel?'selected':''}>${esc(lab(x))}</option>`).join('');
 const allowNew=kind==='remote'&&!session&&!old?.sessionBookingId;
 const initialClient=clients.find(c=>c.id===(old?.clientId||draft.clientId||session?.clientId));
 const canNew=allowNew||kind==='certificate';
 const clientField=`<div class="sale-grid sale-client-fields" style="grid-column:1/-1">
 <select name="clientId" hidden aria-label="Выбранный клиент"><option value=""></option>${canNew?'<option value="__new">Создать</option>':''}${kind==='certificate'?'<option value="__later">Позже</option>':''}${opts(clients,c=>c.id,c=>c.name,initialClient?.id)}</select>
 <label class="sale-field">Имя клиента<input name="certName" maxlength="80" autocomplete="off" value="${esc(initialClient?.name||draft.certName||'')}"></label>
 <label class="sale-field">Telegram<input name="certTelegram" placeholder="@username" maxlength="33" autocapitalize="none" autocomplete="off" value="${esc(initialClient?.telegram||draft.certTelegram||'')}"></label>
 ${kind==='certificate'?'<button type="button" class="link-button" data-sale-later>Заполнить позже</button>':''}
 </div>`;

 const employeeField=`<label class="sale-field" ${kind==='tip'?'data-tip-employee':''}>Исполнитель<select name="employeeId" ${kind==='remote'?'required':''}><option value="">Выбрать</option>${opts(employees,u=>u.id,u=>u.name,old?.employeeId||draft.employeeId||session?.employeeId||(kind==='remote'?studioEngineer()?.id:''))}</select></label>`;
 const dateField=`<label class="sale-field">${kind==='remote'?'Дата заказа':'Дата оплаты'}<input type="date" name="date" required max="${todayKey()}" value="${esc(date)}"></label>`;
 const statusField=kind==='tip'?'':`<label class="sale-field">Статус<select name="saleStatus"><option value="active" ${!old||old.saleStatus==='active'?'selected':''}>${kind==='remote'?'В работе':'Активен'}</option><option value="done" ${old?.saleStatus==='done'?'selected':''}>${kind==='remote'?'Сдано':'Использован'}</option>${kind==='remote'?`<option value="cancelled" ${old?.saleStatus==='cancelled'?'selected':''}>Отменён</option>`:''}</select></label>`;
 const initialAmount=old?.fin11?.base??old?.orderAmount??old?.amount??(kind==='remote'?services.find(s=>s.id===selected)?.price||'':'');
 const comment=old?.comment??draft.comment??'';
 const selectedMethod=old?.method||draft.method||'Наличные';
 d.innerHTML=`<form class="sale-form">
 <header class="sale-header"><div><h2 id="sale-title" tabindex="-1">${old?'Редактировать '+(kind==='remote'?'заказ':kind==='certificate'?'сертификат':'чаевые'):kind==='tip'?'Чаевые':'Новая продажа'}</h2>${old&&kind!=='tip'?`<small>${kind==='remote'?'Дистанционная услуга':'Сертификат'}</small>`:''}</div><button type="button" class="icon-btn sale-close" aria-label="Закрыть" data-sale-close>×</button></header>
 ${kind!=='tip'&&!old?`<div class="sale-kind" role="group" aria-label="Тип продажи"><button type="button" data-sale-kind="remote" aria-pressed="${kind==='remote'}">Дистанционная услуга</button><button type="button" data-sale-kind="certificate" aria-pressed="${kind==='certificate'}">Сертификат</button></div>`:''}
 <div class="sale-body">
 ${kind==='remote'?`<div class="sale-grid sale-main-fields">${clientField}<label class="sale-field">Услуга<select name="serviceId" required>${opts(services,s=>s.id,s=>s.name,selected)}</select></label></div><div class="sale-addons" data-sale-addons hidden></div><div class="sale-grid">${employeeField}${statusField}</div><div class="sale-dates">${dateField}<label class="sale-field">Срок<select name="term">${[2,3,5,7,10,14,21,30].map(n=>`<option value="${n}" ${!old&&n===2?'selected':''}>${n} дн.</option>`).join('')}<option value="custom" ${old?'selected':''}>Своя дата</option></select></label><label class="sale-field sale-deadline">Сдать к<input type="date" name="deadline" required value="${esc(old?.deadline||dateOffset(date,2))}"></label></div>`:`<div class="sale-grid">${clientField}${dateField}${statusField}</div>`}
 ${kind==='certificate'?certificateFields(old):''}
 ${kind==='tip'?`<div class="sale-grid"><label class="sale-field">Распределение<select name="tipMode"><option value="studio">100% студии</option><option value="employee">100% сотруднику</option><option value="custom">Свой процент</option></select></label><label class="sale-field" data-tip-percent>Сотруднику, %<input name="tipPercent" type="number" min="0" max="100" step="1" value="${old?.tipPercent??0}"></label>${employeeField}</div><p class="sale-note" data-tip-preview></p>`:''}
 ${Studio11.fields(old||{},kind==='certificate')}
 <details class="sale-comment"  ${comment?'open':''}><summary>Комментарий <span>(необязательно)</span></summary><input aria-label="Комментарий" name="comment" placeholder="Добавить комментарий" value="${esc(comment)}"></details>
 </div>
 <footer class="sale-footer">
 <div class="sale-footer-controls"><label class="sale-field sale-amount">${kind==='certificate'?'Номинал':'Итого, ₽'}<input name="amount" inputmode="decimal" type="number" min="0.01" step="0.01" required value="${esc(initialAmount)}"></label>
<button class="btn sale-submit" type="submit">${old?'Сохранить':session?'Продать и завершить запись':'Оформить продажу'}</button></div>
 ${kind==='remote'?'<p class="sale-note" data-prepay-note>100% предоплата · отмена исключает сумму из кассы</p>':''}
 </footer></form>`;
 document.body.append(d);d.showModal();const f=d.querySelector('form'),el=f.elements;
 const locked=Boolean((session&&kind!=='certificate')||old?.sessionBookingId);
 if(initialClient)el.clientId.value=initialClient.id;
 else if(kind==='certificate'&&old&&!old.clientId||draft.clientId==='__later'&&kind==='certificate')el.clientId.value='__later';
 else if(canNew)el.clientId.value='__new';
 if(locked){el.certName.readOnly=el.certTelegram.readOnly=true;}
 else KrugClientPicker.bind(f,{name:'certName',telegram:'certTelegram',id:'clientId',onSelect:()=>{if(!el.clientId.value&&canNew)el.clientId.value='__new';el.clientId.dispatchEvent(new Event('change'));}});
 if(kind==='certificate'){
  f.querySelector('[data-sale-later]').onclick=()=>{el.clientId.value=el.clientId.value==='__later'?'__new':'__later';if(el.clientId.value==='__later')el.certName.value=el.certTelegram.value='';el.clientId.dispatchEvent(new Event('change'));};
  bindCertificate(f);
 }else el.certName.required=kind==='remote';
 const redeem=kind==='certificate'?Studio11.redemptionForm(f,old):null;
 if(session&&kind!=='certificate'){
  el.saleStatus?.querySelector('[value="cancelled"]')?.remove();
  if(session.clientId&&el.clientId.value===session.clientId){
   for(const option of el.clientId.options)option.disabled=!option.selected;
  }
 }
 d.querySelector('#sale-title').focus({preventScroll:true});
 d.querySelector('[data-sale-close]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});
 d.querySelectorAll('[data-sale-kind]').forEach(button=>button.onclick=()=>{
  if(button.dataset.saleKind===kind)return;
  const values=Object.fromEntries(new FormData(f));d.close();dialog(button.dataset.saleKind,'',session,values);
 });
 function limits(){if(!el.deadline)return;el.deadline.min=dateOffset(el.date.value,2);el.deadline.max=dateOffset(el.date.value,30);if(el.term.value!=='custom')el.deadline.value=dateOffset(el.date.value,Number(el.term.value));}
 if(el.term){el.term.onchange=limits;el.date.onchange=limits;el.deadline.onchange=()=>el.term.value='custom';limits();}
 function prepayNote(){const note=d.querySelector('[data-prepay-note]');if(note)note.textContent=el.saleStatus.value==='cancelled'?'Отменён · сумма не учитывается в кассе':'100% предоплата · отмена исключает сумму из кассы';}
 if(kind==='remote'){el.saleStatus.addEventListener('change',prepayNote);prepayNote();}
 function addons(reset=false){
 const box=d.querySelector('[data-sale-addons]');if(!el.serviceId||!box)return;
 const s=services.find(x=>x.id===el.serviceId.value);
 const floor=arrangementMinimum(s);
 el.amount.min=String(floor||0.01);
 el.amount.parentElement.firstChild.textContent=floor?'Итого, от 4 000 ₽':'Итого, ₽';
 if(reset)el.amount.value=Math.max(floor,Number(s?.price||0))||'';
 if(!s||!isMixService(s)){box.innerHTML='';box.hidden=true;return;}
 const saved=!reset?old?.mixing:null,flags=isPodcastMix(s)?podcastOptions:mixingOptions;
 box.hidden=false;
 box.innerHTML=`<div class="sale-addons-head"><strong>Дополнительно</strong><span>+500 ₽ за опцию</span></div><div class="sale-addon-grid">${flags.map(([n,t])=>`<label class="sale-check"><input type="checkbox" name="${n}" ${saved?.[n]?'checked':''}><span>${esc(t)}</span></label>`).join('')}${isPodcastMix(s)?'':`<div class="sale-people"><label for="sale-mix-people">Доп. участники</label><div class="sale-stepper"><button type="button" data-step="-1" aria-label="Меньше участников">−</button><input id="sale-mix-people" type="number" min="0" step="1" inputmode="numeric" name="mixPeople" aria-label="Количество дополнительных участников" value="${saved?.people||0}"><button type="button" data-step="1" aria-label="Больше участников">+</button></div></div>`}</div>`;
 const reprice=()=>{try{el.amount.value=mixingQuote(Object.fromEntries(new FormData(f)),s,old).amount;}catch{}};
 box.oninput=reprice;
 box.querySelectorAll('[data-step]').forEach(button=>button.onclick=()=>{const input=el.mixPeople;input.value=Math.max(0,Math.trunc(Number(input.value)||0)+Number(button.dataset.step));reprice();});
 }
 if(el.serviceId){el.serviceId.onchange=()=>addons(true);addons();}
 function split(){if(!el.tipMode)return;const mode=el.tipMode.value;if(mode!=='custom')el.tipPercent.value=mode==='employee'?100:0;const percent=Number(el.tipPercent.value)||0;d.querySelector('[data-tip-percent]').hidden=mode!=='custom';d.querySelector('[data-tip-employee]').hidden=percent<=0;el.employeeId.required=percent>0;d.querySelector('[data-tip-preview]').textContent='Студии '+money(round(Number(el.amount.value||0)*(100-percent)/100))+' · сотруднику '+money(round(Number(el.amount.value||0)*percent/100));}
 if(el.tipMode){el.tipMode.value=old?.tipPercent===100?'employee':old?.tipPercent>0?'custom':'studio';f.addEventListener('input',split);split();}
 f.onsubmit=e=>{e.preventDefault();if(!allowed()||!f.reportValidity())return;
 if(!locked&&el.clientId.value!=='__later'){
  const matched=KrugClientPicker.match(state.clients,el.clientId.value,el.certName.value,el.certTelegram.value);
  el.clientId.value=matched?.id||(canNew?'__new':'');
 }
 const data=Object.fromEntries(new FormData(f)),s=services.find(x=>x.id===data.serviceId),creating=allowNew&&data.clientId==='__new',client=state.clients.find(c=>c.id===data.clientId),emp=employees.find(u=>u.id===data.employeeId),fin11=Studio11.terms(data,old,round(data.amount)),amount=fin11.amount,pct=kind==='tip'?Number(data.tipPercent):0;if(!Number.isFinite(amount)||amount<=0||amount>10000000||pct<0||pct>100||pct>0&&!emp||kind==='remote'&&!client&&!creating||kind==='remote'&&(!s||!emp||data.deadline<dateOffset(data.date,2)||data.deadline>dateOffset(data.date,30)))return alert('Проверьте сумму, клиента, сотрудника и срок (2–30 дней).');
 if(kind==='remote'&&Krug11.calculate({...fin11,saleKind:'remote'}).left<0)return alert('Недостаточно средств для начислений');
 if(kind==='remote'&&fin11.base<arrangementMinimum(s))return alert('Минимальная стоимость аранжировки — 4 000 ₽.');
 const isPaid=kind!=='remote'||data.saleStatus!=='cancelled',cashAmount=isPaid?amount:0;
 if(kind==='remote'&&old&&old.saleStatus!=='cancelled'&&data.saleStatus==='cancelled'&&!confirm('Отменить заказ? Сумма будет исключена из кассы и копилок CRM.'))return;
 const now=new Date().toISOString(),tipEmployee=kind==='tip'?round(amount*pct/100):0;
 let mixing=null;if(kind==='remote'&&isMixService(s)){try{mixing=mixingQuote(data,s,old).mixing;}catch(err){return alert(err.message);}}
 let payment={...old,id:old?.id||crypto.randomUUID(),date:data.date,orderDate:kind==='remote'?data.date:undefined,orderAmount:kind==='remote'?amount:undefined,salePaid:isPaid,clientId:client?.id||'',client:client?.name||'Чаевые',serviceId:kind==='remote'?s.id:'',service:kind==='remote'?s.name:kind==='certificate'?'Сертификат':'Чаевые',amount:cashAmount,method:fin11.method,fin11,employeeId:emp?.id||'',employee:emp?.name||'',performer:kind==='remote'?emp?.name||'':'',comment:data.comment||'',bookingId:'',saleKind:kind,saleStatus:data.saleStatus||'active',deadline:kind==='remote'?data.deadline:'',certificateCode:kind==='certificate'?(old?.certificateCode||crypto.randomUUID().slice(0,8).toUpperCase()):'',tipPercent:pct,tipEmployee,tipStudio:kind==='tip'?round(amount-tipEmployee):0,mixing,createdAt:old?.createdAt||now,updatedAt:now,distributionSnapshot:old?.distributionSnapshot&&Number(old.amount)===cashAmount?old.distributionSnapshot:KrugSettings.distributionSnapshot(kind==='tip'?round(amount-tipEmployee):cashAmount,kind==='remote'?(old?.distributionSnapshot?.categoryId||'online'):'extra',state.settings.distribution)};
 if(kind==='remote'){
   payment.deliveredOn=data.saleStatus==='done'?(old?.deliveredOn||todayKey()):null;
   payment=KrugFinance.remoteSaleFinance(payment,old,state.settings.distribution);
 }
 if(old?.legacyBooking)payment.legacyBooking={...old.legacyBooking,status:data.saleStatus==='done'?'завершено':data.saleStatus==='cancelled'?'отменено':'в процессе',employeeId:emp?.id||old.legacyBooking.employeeId,employee:emp?.name||old.legacyBooking.employee,amount:amount};
 let newProfile;
 if(creating){
  if(payment.saleStatus==='cancelled')return alert('Для отменённого заказа выберите существующего клиента.');
  try{newProfile=newSaleClient(data,now)}catch(err){alert(err.message);return}
  payment.clientId=newProfile.id;payment.client=newProfile.name;
 }
 let applyCertificate;
 if(kind==='certificate'){
  const linked=old&&certificateBooking(old.id);
  if(linked){
   if(!canEditBooking(linked)||linked.status==='завершено')return alert('Запись уже закрыта или недоступна.');
   if(payment.saleStatus!=='done')return alert('Измените дату и время в связанной записи.');
   if(payment.amount!==old.amount||payment.date!==old.date||payment.method!==old.method)return alert('При закрытии нельзя менять исходную оплату.');
   if(linked.clientId&&linked.clientId!==payment.clientId)return alert('Выберите клиента из связанной записи.');
   const lines=f.querySelectorAll('[name=linePrice]');
   if(lines.length!==1||Number(lines[0].value)!==Number(linked.amount)||el.lineService.value!==linked.serviceId)return alert('Услуга и сумма должны совпадать с записью.');
  }
  try{const apply=prepareCertificate(data,payment,old),extra=redeem(payment);applyCertificate=()=>{apply();if(extra)state.payments.push(extra)};}catch(error){alert(error.message);return;}
 }
 if(session){
  const form=document.querySelector('#bookingModalForm');
  if(!form||editingBookingId!==session.id||!form.elements.outcome)return alert('Откройте расчёт сессии заново.');
  if(payment.saleStatus==='cancelled'||form.elements.outcome.value==='absent')return alert('Проверьте статус продажи и записи.');
  payment.sessionBookingId=session.id;
  form.saleDone=()=>d.close();form.pendingSessionSale=payment;form.applyCertificate=applyCertificate;
  try{form.requestSubmit();}finally{delete form.pendingSessionSale;delete form.applyCertificate;}
  if(typeof window==='undefined'&&rows().some(p=>p.id===payment.id))d.close();
  return;
 }
 if(old?.sessionBookingId&&kind!=='certificate'&&old.clientId!==payment.clientId)return alert('Продажа привязана к записи. Нельзя менять клиента.');
 const mutate=()=>{
 applyCertificate?.();
 if(newProfile&&!state.clients.some(c=>c.id===newProfile.id))state.clients.push(newProfile);
 if(kind==='certificate'&&old){
  const b=certificateBooking(old.id);
  if(b&&payment.saleStatus==='done'){
   appendStatusHistory(b,'завершено','Закрыта по сертификату');
   b.status='завершено';b.paymentCreated=true;b.paymentId=payment.id;b.updatedAt=now;
   payment.redeemedBookingId=b.id;
   const extra=state.payments.find(x=>x.id==='extra-'+payment.id);
   if(extra)extra.redeemedBookingId=b.id;
  }
 }
 if(old)state.payments=rows().map(p=>p.id===old.id?payment:p);else state.payments.push(payment);};
 window.KrugCloudState.submit(f,mutate,()=>{d.close();if(!session)render()});};
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-krug-sale],[data-krug-sale-edit]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();if(b.closest('.krug-more-menu')?.open)b.closest('.krug-more-menu').close();if(b.dataset.krugSaleEdit&&rows().some(p=>p.id===b.dataset.krugSaleEdit&&p.saleStatus==='active')&&certificateBooking(b.dataset.krugSaleEdit))return closeCertificate(b.dataset.krugSaleEdit);if(b.hasAttribute('data-krug-sale-edit'))dialog('remote',b.dataset.krugSaleEdit);else dialog(b.dataset.krugSale==='certificate'?'certificate':'remote');},true);
try{render();}catch(e){console.warn('Sales render',e);}
})();
