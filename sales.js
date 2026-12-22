/* Remote sales, certificates and tips. Financial records use shared payments. */
(()=>{
'use strict';
const esc=escapeSettingsText;
const remote=s=>!!s && !/на студии|очно|аренд|запис|час работы/i.test(s.name||'') && (s.deliveryMode==='remote'||/онлайн|online|дистанц|удал[её]н/i.test(s.name||'')||s.categoryId==='design'||/день|дн[ея]|сут|недел/i.test(s.duration||'')||['svc-mixing','svc-mastering','svc-podcast-mix','svc-ghost'].includes(s.id));
const saleServices=()=>catalogServices().filter(s=>s.active!==false&&remote(s));
const rows=()=>state.payments||[];
const allowed=()=>isManagerRole();
const round=n=>Math.round(Number(n)*100)/100;
const dateOffset=(base,days)=>{const d=new Date(base+'T12:00:00');d.setDate(d.getDate()+days);return Number.isFinite(+d)?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'):'';};
const salesButton='<button class="btn secondary krug-create sale-sidebar-create" type="button" data-krug-sale="new"><span>＋</span> Продажа</button>';
function track(kind){
 const list=rows().filter(p=>p.saleKind===kind).sort((a,b)=>kind==='remote'?String(a.deadline).localeCompare(String(b.deadline)):String(b.date).localeCompare(String(a.date)));
 const open=list.filter(p=>!['done','cancelled'].includes(p.saleStatus)),done=list.filter(p=>p.saleStatus==='done'),cancelled=list.filter(p=>p.saleStatus==='cancelled');
 const draw=p=>`<button type="button" class="sale-row" data-krug-sale-edit="${esc(p.id)}"><span><strong>${esc(p.service)} · ${esc(p.client||'Без клиента')}</strong><small>${kind==='remote'?'Сдать '+esc(formatDate(p.deadline))+(p.employee?' · '+esc(p.employee):''):'№ '+esc(p.certificateCode||'—')}</small></span><span><strong>${money(p.orderAmount??p.amount)}</strong>${p.saleStatus==='cancelled'?'<small class="muted">Исключено из кассы · '+money(p.orderAmount??p.amount)+'</small>':''}<small class="${kind==='remote'&&!['done','cancelled'].includes(p.saleStatus)&&p.deadline<todayKey()?'sale-overdue':''}">${p.saleStatus==='cancelled'?'Отменён':p.saleStatus==='done'?(kind==='remote'?'Сдано':'Использован'):(kind==='remote'?(p.deadline<todayKey()?'Просрочено':'В работе'):'Активен')}</small></span></button>`;
 return `<section class="crm-clean-section sale-tracker"><div class="crm-section-head"><div><h2>${kind==='remote'?'Дистанционные заказы':'Сертификаты'}</h2><p>${open.length} ${kind==='remote'?'в работе':'активных'}</p></div></div>${open.map(draw).join('')||'<p class="muted">Пока нет активных.</p>'}${done.length?`<details class="sale-completed"><summary>${kind==='remote'?'Сданные':'Использованные'} · ${done.length}</summary>${done.map(draw).join('')}</details>`:''}${cancelled.length?`<details class="sale-completed"><summary>Отменённые · ${cancelled.length}</summary>${cancelled.map(draw).join('')}</details>`:''}</section>`;
}
const sidebarBase=renderSidebar;renderSidebar=function(){const html=sidebarBase();return allowed()?html.replace(/(<button[^>]*class="btn krug-create"[^>]*>[\s\S]*?<\/button>)/,'$1'+salesButton):html;};
const mobileTabsBase=renderMobileTabs;renderMobileTabs=function(){const html=mobileTabsBase();return allowed()?html.replace(/(<dialog[^>]*krug-more-menu[^>]*>[\s\S]*?<nav>)/,'$1'+salesButton):html;};
const dash=renderDashboard;renderDashboard=function(){let html=dash().replace(/<div class="crm-page-actions">[\s\S]*?<\/div>(?=<\/header>)/,'');if(!allowed())return html;return html.replace('</header>',`</header><div class="sale-trackers">${track('remote')}${track('certificate')}</div>`);};
// Status is derived from completed studio sessions; never from future bookings, tips or online orders.
function withAutoClientStatuses(fn){
 const prior=state.clients;
 state.clients=(prior||[]).map(c=>({...c,status:KrugFinance.classifyClient(c,state.bookings,todayKey()).status,tags:c.status==='Проблемный'?[...new Set([...(c.tags||[]),'проблемный'])]:c.tags}));
 try{return fn();}finally{state.clients=prior;}
}
const clientStatsBase=clientStats;clientStats=function(v){const stats=clientStatsBase(v);const c=findClient(v);if(!c)return stats;const m=KrugFinance.classifyClient(c,state.bookings,todayKey());return {...stats,lastBookingDate:m.lastVisit,daysSinceLast:m.daysSinceLast};};
const clientsBase=renderClients;renderClients=function(...args){return withAutoClientStatuses(()=>clientsBase.apply(this,args)).replace(/<option[^>]*>Проблемный<\/option>/g,'');};
const clientDetail=renderClientDetail;renderClientDetail=function(v){const c=findClient(v),meta=c?KrugFinance.classifyClient(c,state.bookings,todayKey()):null;let html=withAutoClientStatuses(()=>clientDetail(v));
 if(meta)html=html.replace(/<label>Статус<select name="status">[\s\S]*?<\/select><\/label>/,'<div class="field"><label>Автоматический статус</label><strong>'+esc(meta.status)+'</strong><span class="field-note">По завершённым визитам.</span></div>');
 if(meta&&allowed())html=html.replace('<div class="krug-client-summary">','<div class="krug-client-summary"><div><span>Визитов за 90 дней</span><strong>'+meta.days90+'</strong></div><div><span>Средний чек за 90 дней</span><strong>'+money(meta.averageCheck)+'</strong></div>');
 return allowed()&&c?html.replace('<div class="krug-client-summary">','<div class="krug-client-summary"><div><span>Бонусы</span><strong>'+Number(c.loyaltyBalance||0).toLocaleString('ru-RU')+'</strong></div>'):html;};
const pay=renderPayments;renderPayments=function(){let html=pay();return html;};
const paymentFilter=filteredPayments;filteredPayments=function(){return paymentFilter().filter(p=>p.salePaid!==false);};
const payRow=renderPaymentRow;renderPaymentRow=function(p){let html=payRow(p);if(p.tipBookingId)return html.replace(/data-edit="[^"]*"/g,'data-open-booking="'+esc(p.tipBookingId)+'"').replace(/<button[^>]*data-delete="[^"]+"[^>]*>[\s\S]*?<\/button>/g,'');return p.saleKind?html.replace(/data-edit="[^"]*"/g,'data-krug-sale-edit="'+esc(p.id)+'"').replace(p.saleKind==='remote'?/<button[^>]*data-delete="[^"]+"[^>]*>[\s\S]*?<\/button>/g:/$^/g,''):html;};
const listBase=renderBookings;
renderBookings=function(){let html=listBase(), bookings=filteredBookings(), done=bookings.filter(b=>b.status==='завершено'), active=bookings.filter(b=>b.status!=='завершено');if(!done.length)return html;
 const old=bookings.map(renderBookingCard).join('');const replacement=active.map(renderBookingCard).join('')+`<details class="sale-completed booking-completed" ${bookingStatusFilter==='завершено'?'open':''}><summary>Завершённые · ${done.length}</summary>${done.slice().reverse().map(renderBookingCard).join('')}</details>`;return html.replace(old,replacement);};
const oldFiltered=filteredBookings;filteredBookings=function(){const now=Date.now();return oldFiltered().sort((a,b)=>{const x=+new Date(a.date+'T'+a.time),y=+new Date(b.date+'T'+b.time);return (x>=now?0:1)-(y>=now?0:1)||(x>=now?x-y:y-x);});};
const cal=renderCalendarBooking;renderCalendarBooking=function(b){const html=cal(b);if(!allowed()||!b.clientId)return html;const purchased=rows().filter(p=>p.saleKind==='remote'&&p.saleStatus!=='cancelled'&&p.clientId===b.clientId&&(p.orderDate||p.date)===b.date);return purchased.length?html.replace('</article>',`<span class="sale-cal-tag" title="${esc(purchased.map(p=>p.service).join(', '))}">↗ ${esc(purchased.map(p=>p.service).join(', '))}</span></article>`):html;};
// Filter only booking selectors, not payment or settings catalogs.
const allCatalog=catalogServices,allGroups=catalogGroups;
function bookingOnly(fn){return function(...args){const services=allCatalog();const existing=state.bookings.find(b=>b.id===editingBookingId);const filtered=services.filter(s=>!remote(s)||s.id===existing?.serviceId);catalogServices=()=>filtered;catalogGroups=()=>allGroups().filter(g=>filtered.some(s=>s.categoryId===g.id));try{return fn.apply(this,args);}finally{catalogServices=allCatalog;catalogGroups=allGroups;}};}
function withTipForm(fn){return function(...args){
 let html=fn.apply(this,args);
 const current=state.bookings.find(b=>b.id===editingBookingId);
 if(!current||sessionPhase(current)==='before')html=html.replace(/<select name="status">[\s\S]*?<\/select>/,part=>part.replace(/<option value="(?:в процессе|завершено|отменено)"[^>]*>[^<]*<\/option>/g,''));
 if(!allowed()||args[0]?.saleKind==='remote')return html;
 const old=state.bookings.find(b=>b.id===editingBookingId)?.bookingTip||{};
 const pct=Number(old.employeePercent||0),mode=pct===100?'employee':pct>0?'custom':'studio';
 const fields=`<details class="field full booking-tip-fields" ${Number(old.amount)>0?'open':''}><summary>Чаевые${Number(old.amount)>0?' · '+money(old.amount):' (необязательно)'}</summary><div class="booking-tip-grid"><label>Сумма, ₽<input name="bookingTipAmount" type="number" min="0" max="1000000" step="0.01" value="${Number(old.amount)||0}"></label><label>Распределение<select name="bookingTipMode"><option value="studio" ${mode==='studio'?'selected':''}>100% студии</option><option value="employee" ${mode==='employee'?'selected':''}>100% сотруднику</option><option value="custom" ${mode==='custom'?'selected':''}>Свой процент</option></select></label><label data-tip-custom ${mode==='custom'?'':'hidden'}>Сотруднику, %<input name="bookingTipPercent" type="number" min="0" max="100" step="1" value="${pct}"></label></div><p class="muted">Учитываются при завершении записи, отдельно от стоимости услуги и бонусов.</p></details>`;
 return html.replace(/(<div class="field full">\s*<label>Комментарий<\/label>)/,fields+'$1');
};}
renderBookingModal=withTipForm(bookingOnly(renderBookingModal));renderBookingForm=withTipForm(bookingOnly(renderBookingForm));
document.addEventListener('change',e=>{if(e.target.name==='bookingTipMode'){const label=e.target.form?.querySelector('[data-tip-custom]');if(label)label.hidden=e.target.value!=='custom';}},true);
function syncBookingTipPayments(){
 if(!allowed())return;
 for(const b of state.bookings||[]){
  const id='booking-tip-'+b.id,existing=rows().find(p=>p.tipBookingId===b.id),t=b.bookingTip;
  if(!t&&!existing)continue;
  if(b.status!=='завершено'||!t||Number(t.amount)<=0){if(existing)state.payments=rows().filter(p=>p.tipBookingId!==b.id);continue;}
  const payment=KrugFinance.bookingTipPayment(b,existing,state.settings.distribution);
  if(existing)state.payments=rows().map(p=>p.tipBookingId===b.id?payment:p);else state.payments.push(payment);
 }
}
const saleSave=saveState;saveState=function(...args){syncBookingTipPayments();return saleSave.apply(this,args);};
const buildBooking=bookingFromForm;bookingFromForm=function(data){const s=serviceById(data.serviceId)||serviceByName(data.service),old=state.bookings.find(b=>b.id===data.id);if(remote(s)&&old?.serviceId!==s.id)throw Error('Дистанционные услуги оформляются через «Продажа», не через расписание.');
 const minimum=old&&data.outcome&&data.outcome!=='absent'?KrugHourly.minimumHourlySettlement(s,data.actualMinutes,old,bookingDurationMinutes(old)/60):null;
 const result=buildBooking(minimum?{...data,duration:minimum.duration}:data);
 if(minimum){Object.assign(result,minimum);}
 else if(old&&data.outcome&&data.actualMinutes&&data.actualPrice){
 result.duration=Number(data.actualMinutes)+' мин';result.amount=round(data.actualPrice);result.pricingSource='actual';result.pricingType='manual';result.appliedTierHours=null;delete result.actualDurationMinutes;delete result.billableMinutes;
 }
 if(data.outcome)result.sessionOutcome=data.outcome;
 if(allowed()&&data.bookingTipAmount!==undefined){
 const amt=round(data.bookingTipAmount||0),percent=data.bookingTipMode==='employee'?100:data.bookingTipMode==='custom'?Number(data.bookingTipPercent):0;
 if(!Number.isFinite(amt)||amt<0||amt>1000000||!Number.isInteger(percent)||percent<0||percent>100||amt>0&&percent>0&&!result.employeeId)throw Error('Проверьте сумму чаевых и процент сотрудника.');
 const employee=round(amt*percent/100),studio=round(amt-employee);
 const oldTip=old?.bookingTip;
 result.bookingTip={amount:amt,employeePercent:percent,distributionSnapshot:oldTip?.distributionSnapshot&&Number(oldTip.amount)===amt&&Number(oldTip.employeePercent)===percent?oldTip.distributionSnapshot:KrugSettings.distributionSnapshot(studio,'extra',state.settings.distribution)};
 }
 return result;};
document.addEventListener('change',e=>{const el=e.target;if(!el.matches('#bookingCategorySelect,#categorySelect')||!el.closest('#bookingModalForm,#bookingForm'))return;e.stopImmediatePropagation();const form=el.form,select=form.elements.serviceId,options=allCatalog().filter(s=>s.active!==false&&!remote(s)&&s.categoryId===el.value);select.innerHTML=options.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');if(options[0]){applyBookingServiceFields(options[0],form);if(typeof updateBookingConflictWarning==='function')updateBookingConflictWarning();}},true);
window.openSessionSale=b=>dialog('remote','',b);
function dialog(kind='remote',id='',session=null){
 if(!allowed())return;document.querySelector('#krugSaleDialog')?.remove();
 const old=rows().find(p=>p.id===id);if(old)kind=old.saleKind;
 const d=document.createElement('dialog');d.id='krugSaleDialog';d.className='card sale-dialog';
 const clients=(state.clients||[]).filter(c=>c.id),employees=(state.users||[]).filter(u=>u.active!==false);
 const services=saleServices();if(old?.saleKind==='remote'&&!services.some(s=>s.id===old.serviceId))services.push({id:old.serviceId,name:old.service,price:old.orderAmount??old.amount});
 const date=old?.orderDate||old?.date||session?.date||todayKey();const selected=old?.serviceId||services[0]?.id||'';
 const opts=(arr,val,lab,sel)=>arr.map(x=>`<option value="${esc(val(x))}" ${val(x)===sel?'selected':''}>${esc(lab(x))}</option>`).join('');
 d.innerHTML=`<form class="sale-form"><header><h2>${old?'Редактировать':kind==='tip'?'Чаевые':'Продажа'}</h2><button type="button" class="icon-btn" data-sale-close>×</button></header>${kind!=='tip'&&!old?`<label>Тип<select name="kind"><option value="remote" ${kind==='remote'?'selected':''}>Дистанционная услуга</option><option value="certificate" ${kind==='certificate'?'selected':''}>Сертификат</option></select></label>`:''}
 <label>${kind==='remote'?'Дата заказа':'Дата оплаты'}<input type="date" name="date" required max="${todayKey()}" value="${esc(date)}"></label>
 ${kind==='remote'?'<p class="muted">100% предоплата · сумма поступает в кассу при сохранении; отмена заказа исключает её из кассы.</p>':''}
 <label>Клиент<select name="clientId" ${kind==='tip'?'':'required'}><option value="">${kind==='tip'?'Не указан':'Выбрать клиента'}</option>${opts(clients,c=>c.id,c=>c.name+(c.telegram?' · '+c.telegram:''),old?.clientId||session?.clientId)}</select></label>
 ${kind==='remote'?`<label>Услуга<select name="serviceId" required>${opts(services,s=>s.id,s=>s.name,selected)}</select></label><div data-sale-addons></div><label>Исполнитель<select name="employeeId" required><option value="">Выбрать</option>${opts(employees,u=>u.id,u=>u.name,old?.employeeId||session?.employeeId)}</select></label><label>Срок<select name="term"><option value="custom">Выбрать дату</option>${[2,3,5,7,10,14,21,30].map(n=>`<option value="${n}" ${!old&&n===2?'selected':''}>${n} дн.</option>`).join('')}</select></label><label>Сдать к<input type="date" name="deadline" required value="${esc(old?.deadline||dateOffset(date,2))}"></label>`:''}
 ${kind==='tip'?`<label>Распределение<select name="tipMode"><option value="studio">100% студии</option><option value="employee">100% сотруднику</option><option value="custom">Свой процент</option></select></label><label data-tip-percent>Сотруднику, %<input name="tipPercent" type="number" min="0" max="100" step="1" value="${old?.tipPercent??0}"></label><label data-tip-employee>Сотрудник<select name="employeeId"><option value="">Выбрать сотрудника</option>${opts(employees,u=>u.id,u=>u.name,old?.employeeId||session?.employeeId)}</select></label><p class="muted" data-tip-preview></p>`:''}
 <label>${kind==='certificate'?'Номинал сертификата':'Сумма, ₽'}<input name="amount" type="number" min="0.01" step="0.01" required value="${old?.orderAmount??old?.amount??(kind==='remote'?services.find(s=>s.id===selected)?.price||'':'')}"></label>
 <label>Оплата<select name="method">${[...new Set(['Наличные','Перевод','Карта','СБП','На студии',old?.method].filter(Boolean))].map(m=>`<option ${old?.method===m?'selected':''}>${m}</option>`).join('')}</select></label>
 ${kind==='tip'?'':`<label>Статус<select name="saleStatus"><option value="active" ${!old||old.saleStatus==='active'?'selected':''}>${kind==='remote'?'В работе':'Активен'}</option><option value="done" ${old?.saleStatus==='done'?'selected':''}>${kind==='remote'?'Сдано':'Использован'}</option>${kind==='remote'?`<option value="cancelled" ${old?.saleStatus==='cancelled'?'selected':''}>Отменён</option>`:''}</select></label>`}
 <label>Комментарий<input name="comment" value="${esc(old?.comment||'')}"></label><button class="btn" type="submit">Сохранить</button></form>`;
 document.body.append(d);d.showModal();const f=d.querySelector('form'),el=f.elements;
 d.querySelector('[data-sale-close]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});
 if(el.kind)el.kind.onchange=()=>{d.close();dialog(el.kind.value,'',session);};
 function limits(){if(!el.deadline)return;el.deadline.min=dateOffset(el.date.value,2);el.deadline.max=dateOffset(el.date.value,30);if(el.term.value!=='custom')el.deadline.value=dateOffset(el.date.value,Number(el.term.value));}
 if(el.term){el.term.onchange=limits;el.date.onchange=limits;el.deadline.onchange=()=>el.term.value='custom';limits();}
 function addons(reset=false){if(!el.serviceId)return;const s=services.find(x=>x.id===el.serviceId.value),box=d.querySelector('[data-sale-addons]');if(reset)el.amount.value=s?.price||'';if(!s||!isMixService(s)){box.innerHTML='';return;}const saved=!reset?old?.mixing:null;const flags=isPodcastMix(s)?podcastOptions:mixingOptions;box.innerHTML=flags.map(([n,t])=>`<label class="sale-check"><input type="checkbox" name="${n}" ${saved?.[n]?'checked':''}>${esc(t)} (+500 ₽)</label>`).join('')+(isPodcastMix(s)?'':`<label>Доп. участников<input type="number" min="0" step="1" name="mixPeople" value="${saved?.people||0}"></label>`);box.oninput=()=>{try{el.amount.value=mixingQuote(Object.fromEntries(new FormData(f)),s,old).amount;}catch{}};}
 if(el.serviceId){el.serviceId.onchange=()=>addons(true);addons();}
 function split(){if(!el.tipMode)return;const mode=el.tipMode.value;if(mode!=='custom')el.tipPercent.value=mode==='employee'?100:0;const percent=Number(el.tipPercent.value)||0;d.querySelector('[data-tip-percent]').hidden=mode!=='custom';d.querySelector('[data-tip-employee]').hidden=percent<=0;el.employeeId.required=percent>0;d.querySelector('[data-tip-preview]').textContent='Студии '+money(round(Number(el.amount.value||0)*(100-percent)/100))+' · сотруднику '+money(round(Number(el.amount.value||0)*percent/100));}
 if(el.tipMode){el.tipMode.value=old?.tipPercent===100?'employee':old?.tipPercent>0?'custom':'studio';f.addEventListener('input',split);split();}
 f.onsubmit=e=>{e.preventDefault();if(!allowed()||!f.reportValidity())return;const data=Object.fromEntries(new FormData(f)),s=services.find(x=>x.id===data.serviceId),client=clients.find(c=>c.id===data.clientId),emp=employees.find(u=>u.id===data.employeeId),amount=round(data.amount),pct=kind==='tip'?Number(data.tipPercent):0;if(!Number.isFinite(amount)||amount<=0||amount>10000000||pct<0||pct>100||pct>0&&!emp||kind!=='tip'&&!client||kind==='remote'&&(!s||!emp||data.deadline<dateOffset(data.date,2)||data.deadline>dateOffset(data.date,30)))return alert('Проверьте сумму, клиента, сотрудника и срок (2–30 дней).');
 const isPaid=kind!=='remote'||data.saleStatus!=='cancelled',cashAmount=isPaid?amount:0;
 if(kind==='remote'&&old&&old.saleStatus!=='cancelled'&&data.saleStatus==='cancelled'&&!confirm('Отменить заказ? Сумма будет исключена из кассы и копилок CRM.'))return;
 const now=new Date().toISOString(),tipEmployee=kind==='tip'?round(amount*pct/100):0;
 let mixing=null;if(kind==='remote'&&isMixService(s)){try{mixing=mixingQuote(data,s,old).mixing;}catch(err){return alert(err.message);}}
 let payment={...old,id:old?.id||crypto.randomUUID(),date:data.date,orderDate:kind==='remote'?data.date:undefined,orderAmount:kind==='remote'?amount:undefined,salePaid:isPaid,clientId:client?.id||'',client:client?.name||'Чаевые',serviceId:kind==='remote'?s.id:'',service:kind==='remote'?s.name:kind==='certificate'?'Сертификат':'Чаевые',amount:cashAmount,method:data.method,employeeId:emp?.id||'',employee:emp?.name||'',performer:kind==='remote'?emp?.name||'':'',comment:data.comment||'',bookingId:'',saleKind:kind,saleStatus:data.saleStatus||'active',deadline:kind==='remote'?data.deadline:'',certificateCode:kind==='certificate'?(old?.certificateCode||crypto.randomUUID().slice(0,8).toUpperCase()):'',tipPercent:pct,tipEmployee,tipStudio:kind==='tip'?round(amount-tipEmployee):0,mixing,createdAt:old?.createdAt||now,updatedAt:now,distributionSnapshot:old?.distributionSnapshot&&Number(old.amount)===cashAmount?old.distributionSnapshot:KrugSettings.distributionSnapshot(kind==='tip'?round(amount-tipEmployee):cashAmount,kind==='remote'?(old?.distributionSnapshot?.categoryId||'online'):'extra',state.settings.distribution)};
 if(kind==='remote')payment=KrugFinance.remoteSaleFinance(payment,old,state.settings.distribution);
 if(old?.legacyBooking)payment.legacyBooking={...old.legacyBooking,status:data.saleStatus==='done'?'завершено':data.saleStatus==='cancelled'?'отменено':'в процессе',employeeId:emp?.id||old.legacyBooking.employeeId,employee:emp?.name||old.legacyBooking.employee,amount:amount};
 if(old)state.payments=rows().map(p=>p.id===old.id?payment:p);else state.payments.push(payment);saveState();d.close();if(!session)render();};
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-krug-sale],[data-krug-sale-edit]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();if(b.closest('.krug-more-menu')?.open)b.closest('.krug-more-menu').close();if(b.hasAttribute('data-krug-sale-edit'))dialog('remote',b.dataset.krugSaleEdit);else dialog(b.dataset.krugSale==='certificate'?'certificate':'remote');},true);
try{render();}catch(e){console.warn('Sales render',e);}
})();
