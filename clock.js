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
 const e=f.elements,minutes=bookingDurationMinutes(b);
 f.closest('section').querySelector('h2').textContent='Расчёт сессии';
 f.querySelector('.modal-actions').insertAdjacentHTML('beforebegin','<input type="hidden" name="outcome" value="done">');
 if(e.pay11){
  e.artist12.disabled=false;e.artist12.closest('[data-artist12]').hidden=false;e.pay11.disabled=false;e.pay11.closest('[data-pay12]').hidden=false;
  f.querySelector('.booking-tip-fields').hidden=false;e.bookingTipAmount.disabled=false;
  e.pay11.dispatchEvent(new Event('change',{bubbles:true}));
 }
 e.status.closest('.field').hidden=true;e.status.value='завершено';
 const submit=f.querySelector('[type=submit]');
 submit.textContent='Завершить и сохранить';
 f.addEventListener('submit',event=>{
 const n=combinedMinutes(e.duration.value,e.extraStudio?.value);
 const mode=n>minutes?'long':n<minutes?'early':'done';
 e.outcome.value=mode;
 e.status.value='завершено';
 if(mode==='long'&&studioConflictsForBooking({...b,duration:n+' мин'},b.id).length){event.preventDefault();event.stopImmediatePropagation();alert('Продление пересекается с другой бронью.');return;}
 if(mode==='long'&&studioTimestamp(b.date,b.time)+n*60000>Date.now())e.status.value='в процессе';
 },true);
}
setInterval(()=>{if(currentUser()&&!document.querySelector('dialog[open],#bookingModalForm'))setupTimers();},15000);

if(typeof document!=="undefined"){
const bookingPrices=':is(#bookingForm,#bookingModalForm) :is(input[name="amount"],input[name="actualPrice"],input[name="bookingTipAmount"],input[data-extra-sum])';
document.addEventListener('wheel',()=>{
 const active=document.activeElement;
 if(active?.matches(bookingPrices))active.blur();
},{capture:true,passive:true});
document.addEventListener('keydown',event=>{
 if(['ArrowUp','ArrowDown'].includes(event.key)&&event.target.matches?.(bookingPrices))event.preventDefault();
});
}
