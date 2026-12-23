'use strict';
function studioTabs(){
  const finance=[['finance','Обзор'],['payments','Оплаты'],['expenses','Расходы'],['payouts','Выплаты'],['budget','Копилки'],['reports','Отчёты']];
  const schedule=[['calendar','Календарь'],['bookings','Список']];
  if(view==='clients')return '<nav class="studio-tabs studio-clients"><button class="active" data-view="clients">Клиенты</button></nav>';
  const items=[finance,schedule].find(group=>group.some(([key])=>key===view));
  if(!items)return '';
  const tabs=items.filter(([key])=>canViewSection(key)).map(([key,title])=>
    `<button data-view="${key}" ${key===view?'class="active" aria-current="page"':''}>${title}</button>`).join('');
  return '<nav class="studio-tabs" aria-label="Режимы раздела">'+tabs+'</nav>';
}

(()=>{
  const $=selector=>document.querySelector(selector);
  function fold(node,label,open=false){
    if(!node||node.parentNode.matches('.studio-fold'))return;
    const d=document.createElement('details'),s=document.createElement('summary');
    d.className='studio-fold';s.textContent=label;d.open=open;
    node.before(d);d.append(s,node);
    node.addEventListener('invalid',()=>d.open=true,true);
  }
  function quickForm(form){
    const more=document.createElement('details');
    more.className='studio-more full';
    more.innerHTML='<summary>Контакты и комментарий</summary><div class="form-grid"></div>';
    for(const key of ['phone','telegram','comment']){
      const field=form.elements[key];
      if(field)more.lastChild.append(field.closest('.field'));
    }
    form.querySelector('#bookingConflictWarning').before(more);
    more.addEventListener('invalid',()=>more.open=true,true);
    const when=document.createElement('span');
    when.className='studio-when';
    const updateTime=()=>{
      const {date,time}=form.elements;
      when.textContent=date.value&&time.value?formatDate(date.value)+' · '+time.value:'';
    };
    form.querySelector('.modal-actions').prepend(when);
    form.addEventListener('input',updateTime);updateTime();
    const status=form.elements.status,warning=status.closest('.field').nextElementSibling;
    if(warning?.matches('.ux-form-intro')){
      const update=()=>warning.hidden=status.value!=='завершено';
      status.addEventListener('change',update);update();
    }
    const input=form.elements.client;
    if(!editingBookingId && !input.hasAttribute('list')){
      const list=document.createElement('datalist');
      list.id='studio-people';
      const clients=state.clients.filter(canViewClient);
      for(const client of clients){
        const o=document.createElement('option');
        o.value=client.name;o.label=[client.phone,client.telegram].filter(Boolean).join(' · ');
        list.append(o);
      }
      input.setAttribute('list',list.id);form.append(list);
      input.addEventListener('change',()=>{
        const matches=clients.filter(c=>c.name===input.value);
        if(matches.length===1)for(const k of ['phone','telegram']){
          if(!form.elements[k].value)form.elements[k].value=matches[0][k]||'';
        }
      });
    }
  }
  function markNow(){
    if(!$('.calendar-grid'))return;
    const now=KrugSettings.zonedParts(new Date(),generalSettings().timezone);
    const step=Number(generalSettings().calendarSlotMinutes);
    const minutes=Number(now.hour)*60+Number(now.minute);
    const slot=minutes-minutes%step;
    $('.studio-now')?.classList.remove('studio-now');
    const cell=document.querySelector('[data-calendar-slot="'+todayKey()+'|'+formatMinutes(slot)+'"]');
    if(cell){
      cell.style.setProperty('--clock-position',((minutes-slot)/step*100)+'%');
      cell.classList.add('studio-now');
    }
  }
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-pending-only]')){
      bookingSearchFilter=bookingEmployeeFilter=bookingServiceFilter='';
      bookingDateFilter=todayKey();bookingStatusFilter='заявка';
    }
  },true);
  setInterval(markNow,30000);
  const base=render;
  let previous='',offset=0;
  render=function studioRender(){
    const old=$('.calendar-grid');
    if(old)offset=old.scrollTop;
    base();
    if(!currentUser())return;
    const grid=$('.calendar-grid');
    if(grid){
      const key=calendarMode+calendarDate;
      const start=Math.max(0,Number(calendarStartHour())||0);
      grid.scrollTop=key===previous?offset:Math.max(0,start*CALENDAR_HOUR_HEIGHT-12);
      previous=key;
      markNow();
      if(matchMedia('(max-width:940px)').matches){
        for(const [a,label] of [['prevCalendarPeriod','←'],['todayCalendar','Сегодня'],['nextCalendarPeriod','→']]){
          const btn=$('[data-action='+a+']');
          if(btn){btn.setAttribute('aria-label',btn.textContent);btn.textContent=label}
        }
        const today=grid.querySelector('.calendar-day-head.today');
        if(today)grid.scrollLeft=Math.max(0,today.offsetLeft-grid.offsetLeft-55);
      }
      $('[data-close-session]')?.addEventListener('click',()=>{selectedBookingId=null;render()});
    }else previous='';
    if(view==='bookings')document.querySelectorAll('.krug-nav [data-view=calendar],.mobile-tabs [data-view=calendar]').forEach(n=>n.classList.add('active'));
    const form=$('#bookingModalForm');
    if(form)quickForm(form);
    document.querySelectorAll('#bookingModalForm,#bookingForm,#paymentForm').forEach(setupMixing);
    if(view==='settings'){
      fold($('#userForm')?.closest('section'),'＋ Добавить сотрудника');
      document.querySelectorAll('.krug-service-group form[data-service-item-row]').forEach(form=>{
        fold(form,form.querySelector('[name=name]')?.value||'Параметры услуги');
      });
      document.querySelectorAll('[data-settings-general],[data-settings-employee],[data-settings-section=payouts]').forEach(f=>{
        const title=f.querySelector('h3,h4');
        if(title)fold(f,title.textContent);
      });
    }
    if(view==='bookings')$('[data-all-sessions]')?.addEventListener('click',()=>{
      bookingDateFilter=bookingStatusFilter=bookingEmployeeFilter=bookingServiceFilter=bookingSearchFilter='';
      render();
    });
    if(view==='payouts'){
      const history=$('.payouts-page>section:last-child');
      if(history&&!payoutEmployeeFilter)fold(history,'История выплат');
    }
    if(view==='finance'){
      const graph=$('.krug-finance-trend');
      if(graph)graph.remove(); // Temporarily hide the legacy period chart.
      // Identical operations remain in the section navigation.
      const shortcuts=$('.finance-v2 .f-actions')?.closest('section');
      if(shortcuts && [...shortcuts.querySelectorAll('[data-view]')].every(b=>
        document.querySelector('.studio-tabs [data-view="'+b.dataset.view+'"]')))shortcuts.remove();
    }
    if(view==='dashboard'&&!$('.crm-today-row')){
      const section=$('.crm-today-list')?.closest('section');
      section?.classList.add('studio-empty');
    }
    const tab=$('.studio-tabs .active');
    if(tab)tab.parentNode.scrollLeft=Math.max(0,tab.offsetLeft-tab.parentNode.offsetLeft-24);
    if(typeof setupTimers==='function')setupTimers();
  };
  render();
})();
