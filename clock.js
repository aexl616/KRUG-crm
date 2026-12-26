'use strict';
// Cancelled remains the compatible storage status for old clients.
function studioStatus(booking){
  return booking.status==='отменено' && booking.autoReason==='no_show'?'Не пришёл':
    booking.status==='отменено' && booking.autoReason==='expired'?'Истекла заявка':statusTitle(booking.status);
}
function studioManagementToken(){
  const session=window.KrugCrmAuth?.sessionToken();
  return session && currentUser()?.role==='owner'?'crm:'+session:'';
}

function sessionPhase(b,now=Date.now()){
 if(!b||['завершено','отменено'].includes(b.status))return 'closed';
 const start=studioTimestamp(b.date,b.time);
 return now<start?'before':now<start+bookingDurationMinutes(b)*60000?'running':'due';
}
function setupTimers(){
 if(!currentUser())return;
 const b=state.bookings.find(x=>x.id===selectedBookingId);
 const panel=document.querySelector('.krug-booking-primary');
 if(panel&&b&&!b.miniAppBookingId&&canChangeBookingStatus(b)){
 const phase=sessionPhase(b);
 if(phase==='before')panel.querySelector('[data-status="в процессе"]')?.remove();
 if(['running','due'].includes(phase)){
 panel.querySelectorAll('[data-side-status-booking]').forEach(x=>x.remove());
 if(!panel.querySelector('[data-settle]'))panel.insertAdjacentHTML('afterbegin','<button class="btn" data-settle>Расчёт</button><button class="btn secondary" data-absent>Не пришёл</button>');
 panel.querySelector('[data-settle]').textContent=phase==='due'?'Завершить сессию':'Завершить раньше';
 panel.querySelector('[data-settle]').onclick=()=>openSessionReview(b);
 panel.querySelector('[data-absent]').onclick=()=>markAbsent(b);
 }}
 const top=document.querySelector('.krug-topbar');
 if(!top)return;
 let banner=document.querySelector('[data-clock-notice]');
 if(!banner){banner=document.createElement('div');banner.dataset.clockNotice='';top.after(banner);}
 const due=accessibleBookings().filter(x=>!x.miniAppBookingId&&sessionPhase(x)==='due'&&canChangeBookingStatus(x));
 banner.hidden=!due.length;banner.replaceChildren();
 for(const x of due){
 const btn=document.createElement('button');btn.className='btn secondary';btn.textContent=x.client+' · '+formatDate(x.date)+' '+x.time+' · Завершить сессию';btn.onclick=()=>openSessionReview(x);banner.append(btn);
 }
}
function markAbsent(b){
 if(!canChangeBookingStatus(b)||!confirm('Отметить неявку и освободить время?'))return;
 updateBookingStatus(b.id,'отменено');b.autoReason='no_show';saveState();render();
}
function openSessionReview(b){
 if(!canChangeBookingStatus(b)||!['running','due'].includes(sessionPhase(b)))return;
 editingBookingId=b.id;bookingModalOpen=true;render();
 const f=document.querySelector('#bookingModalForm');if(!f)return;
 const e=f.elements,minutes=bookingDurationMinutes(b),primaryMinutes=bookingDurationMinutes(b.studioLines?.[0]||b);
 f.closest('section').querySelector('h2').textContent='Расчёт сессии';
 f.querySelector('.modal-actions').insertAdjacentHTML('beforebegin','<div class="field full"><label>Результат сессии<select name="outcome"><option value="done">Завершена по плану</option><option value="early">Закончил раньше</option><option value="long">Продлил</option><option value="absent">Не пришёл</option></select></label><div class="actions">'+(isManagerRole()?'<button type="button" class="btn secondary" data-session-sale>+ Продажа</button><button type="button" class="btn secondary" data-session-tip>Чаевые</button>':'')+'</div></div>');
 if(e.pay11){
  e.artist12.disabled=false;e.artist12.closest('[data-artist12]').hidden=false;e.pay11.disabled=false;e.pay11.closest('[data-pay12]').hidden=false;
  f.querySelector('.booking-tip-fields').hidden=false;e.bookingTipAmount.disabled=false;
  e.pay11.dispatchEvent(new Event('change',{bubbles:true}));
 }
 e.status.closest('.field').hidden=true;e.status.value='завершено';
 const submit=f.querySelector('[type=submit]');
 e.outcome.closest('label').insertAdjacentHTML('afterend','<details class="session-exact"><summary>Уточнить время и цену основной услуги</summary><label>Минут основной услуги<input type="number" min="1" max="1440" step="1" name="actualMinutes"></label><label>Согласованная стоимость, ₽<input type="number" min="0" step="0.01" name="actualPrice"></label><p class="muted" data-minimum-hour hidden></p></details>');
 const exact=f.querySelector('.session-exact'), notice=f.querySelector('[data-minimum-hour]');
 function minimumQuote(){
 const quote=KrugHourly.minimumHourlySettlement(serviceById(e.serviceId.value),e.actualMinutes.value,b.studioLines?.[0]||b,primaryMinutes/60);
 return quote;
 }
 function syncMinimum(){
 let quote=null;try{quote=minimumQuote();}catch(err){notice.hidden=false;notice.textContent=err.message;return;}
 const wasLocked=e.actualPrice.readOnly;
 e.actualPrice.readOnly=!!quote;
 notice.hidden=!quote;
 if(quote){e.actualPrice.value=quote.amount;notice.textContent='Минимум 1 оплачиваемый час · '+money(quote.amount);}
 else if(wasLocked)e.actualPrice.value='';
 }
 e.actualMinutes.addEventListener('input',syncMinimum);
 e.serviceId.addEventListener('change',syncMinimum);
 exact.ontoggle=ev=>{if(!ev.target.open){e.actualMinutes.value='';e.actualPrice.value='';syncMinimum();}};
 function adjust(){
 const mode=e.outcome.value;
 if(e.pay11)e.pay11.required=mode!=='absent';
 e.status.value=mode==='absent'?'отменено':'завершено';
 submit.textContent=mode==='absent'?'Отметить неявку':'Завершить и сохранить';
 if(mode==='early'&&minutes<=60){exact.open=true;e.actualMinutes.focus();}
 else if(mode==='early'||mode==='long')e.duration.focus();
 }
 if(sessionPhase(b)==='running'){
 e.outcome.value='early';
 const elapsed=Math.max(1,Math.floor((Date.now()-studioTimestamp(b.date,b.time))/60000));
 if(elapsed<60&&elapsed<minutes){exact.open=true;e.actualMinutes.value=elapsed;syncMinimum();}
 }
 adjust();e.outcome.onchange=adjust;
 f.querySelector('[data-session-tip]')?.addEventListener('click',()=>{f.querySelector('.booking-tip-fields').open=true;e.bookingTipAmount.focus();});
 f.querySelector('[data-session-sale]')?.addEventListener('click',()=>window.openSessionSale(b));
 f.addEventListener('submit',event=>{
 const mode=e.outcome.value,n=combinedMinutes(e.actualMinutes.value?e.actualMinutes.value+' мин':e.duration.value,e.extraStudio?.value);
 if(mode==='absent'){event.preventDefault();event.stopImmediatePropagation();bookingModalOpen=false;editingBookingId=null;markAbsent(b);render();return;}
 try{syncMinimum();if(e.actualMinutes.value&&minimumQuote())e.actualPrice.value=minimumQuote().amount;}catch(err){event.preventDefault();event.stopImmediatePropagation();alert(err.message);return;}
 if(Boolean(e.actualMinutes.value)!==Boolean(e.actualPrice.value)){event.preventDefault();event.stopImmediatePropagation();alert('Укажите и минуты, и сумму.');return;}
 if((mode==='early'&&n>=minutes)||(mode==='long'&&n<=minutes)||(mode==='done'&&n!==minutes)){
 event.preventDefault();event.stopImmediatePropagation();alert('Выберите длительность, соответствующую результату сессии.');return;}
 if(mode==='long'&&studioConflictsForBooking({...b,duration:n+' мин'},b.id).length){event.preventDefault();event.stopImmediatePropagation();alert('Продление пересекается с другой бронью.');return;}
 if(mode==='long'&&studioTimestamp(b.date,b.time)+n*60000>Date.now())e.status.value='в процессе';
 },true);
}
setInterval(()=>{if(currentUser()&&!document.querySelector('dialog[open],#bookingModalForm'))setupTimers();},15000);
