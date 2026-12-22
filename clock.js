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

const setupTimers=(()=>{
  let policy,loading=false,refresh=0;
  async function rpc(action,options={}){
    const session=window.KrugCrmAuth?.sessionToken();
    if(!session)throw new Error('Войдите в CRM.');
    const response=await fetch('/api/crm-state',{method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+session},
      body:JSON.stringify({action,...options})});
    const result=await response.json();
    if(!response.ok||!result.ok)throw new Error(result.message||'Не удалось обновить настройки');
    return result.data;
  }
  function warning(){
    if(!currentUser()||!policy)return;
    const now=Date.now();
    const messages=[];
    for(const b of accessibleBookings()){
      if(!['заявка','подтверждено','в процессе'].includes(b.status))continue;
      const start=studioTimestamp(b.date,b.time);
      const running=b.status==='в процессе';
      if(!running&&(!policy.enabled||start<Date.parse(policy.since)||b.paymentCreated||b.paymentId))continue;
      const due=start+60000*(running?bookingDurationMinutes(b):b.status==='заявка'?0:policy.grace);
      if(!Number.isFinite(due))continue;
      if(running?(now<due||now>due+3600000):(due-now>300000||now>=due))continue;
      const note=running?'Время вышло. Проверьте оплату и завершите сессию':
        'Через '+Math.ceil((due-now)/60000)+' мин '+(b.status==='заявка'?'заявка отменится':'будет отмечена неявка');
      messages.push(b.time+' · '+b.client+' — '+note);
    }
    const banner=document.querySelector('[data-clock-notice]');
    if(banner){banner.hidden=!messages.length;banner.textContent=messages.join('  /  ')}
  }
  function controls(){
    const root=document.querySelector('[data-clock-controls]');
    if(!root || !policy || root.querySelector("form"))return;
    root.innerHTML='<summary>Автоматическая отмена и неявки</summary><form class="section"><label><input type="checkbox" name="enabled"> Включить автоматический контроль</label><p>Заявка отменяется в начале сессии. Для подтверждённой записи действует время ожидания. Начатые сессии завершаются вручную.</p><label>Ожидание, мин <input type="number" min="0" max="120" required name="grace"></label><button class="btn">Сохранить</button> <output></output></form>';
    const f=root.querySelector('form');
    f.elements.grace.value=policy.grace;f.elements.enabled.checked=policy.enabled;
    f.onsubmit=async e=>{
      e.preventDefault();e.stopPropagation();
      const button=f.querySelector('button'),out=f.querySelector('output');
      button.disabled=true;
      try{
        policy=await rpc('clockSave',{enabled:f.elements.enabled.checked,grace:f.elements.grace.valueAsNumber});
        out.textContent='Сохранено';warning();
      }catch(error){out.textContent=error.message}finally{button.disabled=false}
    };
  }
  function setup(){
    if(!currentUser())return;
    const title=document.querySelector('.krug-topbar');
    if(title&&!document.querySelector('[data-clock-notice]'))title.insertAdjacentHTML('afterend','<div role="status" hidden data-clock-notice></div>');
    const general=document.querySelector('[data-settings-general=bookings]')||document.querySelector('[data-settings-general]');
    if(window.KrugCrmAuth?.sessionToken()&&isOwner()&&general&&!document.querySelector('[data-clock-controls]')){
      const target=general.closest('details')||general;
      target.insertAdjacentHTML('afterend','<details class="studio-fold" data-clock-controls><summary>Автоматическая отмена и неявки</summary>Загрузка правил…</details>');
    }
    const b=state.bookings.find(item=>item.id===selectedBookingId);
    const pane=document.querySelector('.krug-booking-inspector');
    if(pane && b?.autoReason && b.status==='отменено' && canChangeBookingStatus(b) &&
      (!b.miniAppBookingId||isOwner()) && studioTimestamp(b.date,b.time)+bookingDurationMinutes(b)*60000>Date.now() && !pane.querySelector('[data-reopen]')){
      const btn=document.createElement('button');
      btn.type='button';btn.className='btn';btn.dataset.reopen='';btn.textContent='Клиент пришёл · Начать';
      btn.onclick=async()=>{
        if(studioConflictsForBooking({...b,status:'в процессе'},b.id).length)return alert('Это время уже занято.');
        if(!confirm('Начать эту сессию сейчас? Освобождённые бонусы останутся у клиента.'))return;
        btn.disabled=true;
        try{
          if(b.miniAppBookingId){
            await rpc('restoreSession',{id:b.miniAppBookingId});
            document.dispatchEvent(new CustomEvent('krug:miniapp-refresh'));
          }else{
            delete b.autoReason;updateBookingStatus(b.id,'в процессе');saveState();render();
          }
        }catch(error){alert(error.message)}finally{btn.disabled=false}
      };
      pane.querySelector('header')?.after(btn);
    }
    controls();warning();
    if(!loading && Date.now()>refresh && window.KrugCrmAuth?.sessionToken()){
      loading=true;refresh=Date.now()+60000;
      rpc('clockGet').then(data=>{policy=data;controls();warning()}).catch(()=>{
        const root=document.querySelector('[data-clock-controls]');
        if(root)root.textContent='Правила недоступны. Проверьте подключение.';
      }).finally(()=>{loading=false});
    }
  }
  setInterval(setup,30000);
  return setup;
})();
