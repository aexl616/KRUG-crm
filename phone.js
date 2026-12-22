(()=>{
  if(!/iPhone|iPad|iPod/.test(navigator.userAgent))return;
  const installed=navigator.standalone||matchMedia('(display-mode: standalone)').matches;
  const ready=installed&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const registration=ready?navigator.serviceWorker.register('/phone-sw.js').then(()=>navigator.serviceWorker.ready).catch(()=>null):null;
  const token=()=>window.KrugCrmAuth?.sessionToken();
  async function api(op,sub){
    const res=await fetch('/api/crm-state',{method:'POST',headers:{Authorization:'Bearer '+token(),'Content-Type':'application/json'},
      body:JSON.stringify({action:'phone',op,sub}),keepalive:true});
    if(!res.ok)throw Error('phone');
    return (await res.json()).data;
  }
  async function setup(box){
    const button=box.querySelector('button'),note=box.querySelector('p');
    if(!installed){note.textContent='В Safari нажми «Поделиться» → «На экран Домой». Открой CRM с новой иконки.';return}
    if(!ready){note.textContent='Для уведомлений нужна iOS 16.4 или новее.';return}
    if(Notification.permission==='denied'){note.textContent='Разреши уведомления КРУГ в настройках iPhone.';return}
    const failed=()=>{note.textContent='Не удалось подключиться. Проверь интернет и войди заново.'};
    try {
      const reg=await registration;
      const manager=reg.pushManager;
      let sub=await manager.getSubscription();
      let active=sub&&await api('status',sub);
      const {key}=await api('key');
      const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
      function show(){
        button.hidden=false;button.style.display='block';
        button.textContent=active?'Отключить на этом iPhone':'Включить на этом iPhone';
        note.textContent=(active?'Подключено. ':'')+'Все облачные события и напоминания за 30, 15 и 5 минут. Настройки ленты отдельно.';
      }
      show();
      button.onclick=async()=>{
        button.disabled=true;
        try{
          if(active){
            await api('unsubscribe',sub);
            await sub.unsubscribe();
            active=false;sub=null;
          }else{
            sub=await manager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
            active=await api('subscribe',sub);
          }
          show();
          if(active)note.textContent='Подключено. В течение минуты придёт тестовое уведомление.';
        }catch(e){
          if(e.name==='NotAllowedError')note.textContent='Разреши уведомления в настройках iPhone.';
          else failed();
        }finally{button.disabled=false}
      };
    }catch{failed()}
  }
  function mount(){
    const settings=document.querySelector('.nc-settings');
    if(!settings||settings.parentNode.querySelector('.phone-push')||!token()||!isOwner())return;
    const box=document.createElement('section');
    box.className='phone-push';
    box.innerHTML='<strong>Уведомления на iPhone</strong><p class="muted" role="status">Проверяем подключение…</p><button style="display:none" hidden type="button" class="btn"></button>';
    settings.before(box);
    settings.querySelectorAll('p.muted,[data-nc-permission],label:has([data-nc-pref=system])').forEach(el=>el.style.display='none');
    setup(box);
  }
  new MutationObserver(mount).observe(document.body,{childList:true,subtree:true});
  document.addEventListener('click',async e=>{
    if(!ready||!e.target.closest('[data-action=logout]'))return;
    const reg=await registration;
    const sub=await reg?.pushManager.getSubscription();
    if(sub)await sub.unsubscribe();
  },true);
})();
