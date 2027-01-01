(() => {
  'use strict';

  const TOKEN_KEY = 'krug-crm-session-v1';
  const API_URL = '/api/crm-state';
  const COLLECTIONS = ['clients','bookings','payments','expenses','payouts','studioBlocks','rules11','walletChanges'];
  const VERSION_KEY = 'krug-crm-cloud-version-v1';
  let cloudVersion = Number(sessionStorage.getItem(VERSION_KEY) || 0);
  let overview = null;
  let syncing = false;
  let bootstrapped = false;
  let pushTimer = null;
  let baseline = null, generation=0, booting=false, blocked=false, pendingRender=false, ownerKey='', conflicted=false;
  const core=window.KrugSyncCore;
  const draftKey=()=> 'krug-crm-pending-v125:'+String(currentUser()?.id||'')+':'+String(currentRole());
  const editing=()=>Boolean(document.querySelector('dialog[open],.modal-backdrop,#bookingForm')||document.activeElement?.closest('form'));
  let pendingVersion=0,checking=false,lastCheck=0,offline=false,savingForm=false;
  function paint(){
    const btn=document.querySelector('[data-sync130]');if(!btn)return;
    const pending=savingForm||!!pushTimer||syncing;
    const label=offline?'Нет связи':blocked||uncertain?'Не сохранено':pending?'Сохранение…':pendingVersion>cloudVersion?'Есть обновления':!bootstrapped?'Подключение…':'Синхронизировано';
    btn.style.color=offline||blocked||uncertain?'#ff6655':pending?'#ff9933':pendingVersion>cloudVersion?'#6daaff':'#65cd91';
    btn.title=label+(lastCheck?' · '+new Date(lastCheck).toLocaleTimeString('ru-RU'):'')+' · Обновить';
    btn.setAttribute('aria-label',btn.title);
    btn.onclick=()=>{if(editing())return alert('Завершите заполнение формы. Обновления загрузятся после закрытия.');refresh(true)};
  }
  async function refresh(full=false){
    if(!token()||checking||syncing||document.hidden)return;
    if(!bootstrapped)return bootstrap();
    checking=true;const g=generation;
    try{
      if(!full||editing()||dirty()||blocked){
        const result=await request('version');if(g!==generation)return;
        pendingVersion=Number(result.version);
        if(retryable&&blocked&&!conflicted&&!uncertain&&!syncing){
          retryable=blocked=false;
          await push();
          return;
        }
      }
      if((full||pendingVersion>cloudVersion)&&!editing()&&!dirty()&&!blocked)await pull();
      if(g===generation){offline=false;lastCheck=Date.now();}
    }catch{offline=true}finally{checking=false;paint()}
  }
  function renderWhenIdle(){
    if(editing()){pendingRender=true;return;}
    pendingRender=false;if(typeof render==='function')render();
  }
  function notice(message,actions=false){
    let el=document.querySelector('#krug-sync-notice');
    if(!message){el?.remove();return;}
    if(!el){el=document.createElement('aside');el.id='krug-sync-notice';el.setAttribute('role','status');document.body.append(el);}
    el.replaceChildren(document.createTextNode(message));
    if(actions){
      const btn=document.createElement('button');
      btn.type='button';btn.textContent='Повторить';
      btn.onclick=async()=>{
        if(syncing)return;
        if(conflicted){
          if(!confirm('Сохранить ваши значения в конфликтующих полях? Остальные изменения другого сотрудника сохранятся.'))return;
          const g=generation;
          syncing=true;
          try{
            const latest=await request('get');
            if(g!==generation)return;
            const local=snapshot(),next=remoteWrite(latest.data);
            const merged=core.mergeSnapshots(baseline,local,next);
            checkSchedule(baseline,local,next,merged.result);
            absorbRemote(latest);
            applySnapshot({...latest.data,...merged.result});
            baseline=next;
            if(baseSaveState)baseSaveState();
          }catch(e){
            if(g===generation)notice(e.message||'Не удалось получить актуальные данные. Повторите.',true);
            return;
          }finally{if(g===generation)syncing=false;}
        }
        retryable=conflicted=blocked=false;
        persist();await push();
      };
      el.append(btn);
      const cancel=document.createElement('button');
      cancel.type='button';cancel.textContent='Отменить несохранённые изменения';
      cancel.onclick=async()=>{
        if(syncing||uncertain||!confirm('Отменить только локальные несохранённые изменения?'))return;
        const g=generation;
        try{
          await pull({force:true});
          if(g===generation)retryable=blocked=conflicted=false;
        }catch(e){if(g===generation)notice('Не удалось получить данные. Черновик сохранён.',true);}
      };
      el.append(cancel);
    }
  }
  // Compare live rows synchronously. Detached copies are only needed across awaits.
  function liveRows(){
    return Object.fromEntries(writeCollections.map(k=>[k,Array.isArray(state[k])?state[k]:[]]));
  }
  function dirty(local=liveRows()){return !!baseline&&!core.equal(baseline,local);}
  function receiptChange(changes){
    return !!(changes.bookings||changes.payments);
  }
  let connectedUser='', retryable=false, initialState=null, uncertain=null;
  const privateFields=[...COLLECTIONS,'notifications','sentReminderKeys','notificationCriticalKeys'];
  const sharedSnapshot=()=>Object.fromEntries(COLLECTIONS.map(k=>[k,clone(state[k]||[])]));
  function clearPrivate(){
    for(const k of COLLECTIONS)state[k]=[];
    state.notifications=[];state.sentReminderKeys={};state.notificationCriticalKeys={};
    if(typeof notificationTakeSnapshot==='function')notificationSnapshot=notificationTakeSnapshot();
    if(typeof bookingModalOpen!=='undefined'){
      bookingModalOpen=false;editingBookingId=null;selectedBookingId=null;editingPaymentId=null;
      bookingSlotDraft=null;selectedClientName=null;
    }
  }
  function prepareSession(user){
    const key=user.id+':'+user.role;
    if(connectedUser===key)return;
    if(connectedUser)endSession();
    connectedUser=key;
    if(typeof dataStore!=='undefined'){
      const adapter=dataStore.adapter;
      adapter.privateFields=privateFields;
      adapter.cloud=true;
    }
    clearPrivate();
    ownerKey=key;
    initialState=sharedSnapshot();
  }
  function endSession(){
    if(!connectedUser&&!bootstrapped)return;
    persist();
    connectedUser='';state.sessionUserId=null;
    sessionStorage.removeItem('krug-app-admin-import-snapshot');
    clearPrivate();
    reset(false);
    if(baseSaveState)baseSaveState();
  }

  // A journal belongs to one employee and one tab. Other tabs must not erase it.
  function journal(){
    try{return typeof localStorage==='undefined'?sessionStorage:localStorage;}
    catch{return sessionStorage;}
  }
  function journalKey(){
    let id=sessionStorage.getItem('krug-tab133');
    if(!id){
      id=globalThis.crypto?.randomUUID?.()||String(Date.now())+Math.random();
      sessionStorage.setItem('krug-tab133',id);
    }
    return draftKey()+':'+id;
  }
  function compact(base,local,changes=core.delta(base,local)){
    const old={},next={};
    for(const [key,change] of Object.entries(changes)){
      const ids=new Set([...(change.remove||[]),...(change.upsert||[]).map(r=>r.id)]);
      old[key]=base[key].filter(r=>change.replace||ids.has(r.id));
      next[key]=local[key].filter(r=>change.replace||ids.has(r.id));
    }
    return {base:old,local:next};
  }
  function loadDrafts(){
    const store=journal(),own=journalKey(),keys=[own];
    for(let i=0;i<store.length;i++){
      const k=store.key(i);
      if(k!==own&&k?.startsWith(draftKey()+':')&&!sessionStorage.getItem('krug-ignore:'+k))keys.push(k);
    }
    const drafts=[];
    const legacy=sessionStorage.getItem(draftKey());
    if(legacy&&!store.getItem(own))drafts.push(JSON.parse(legacy));
    for(const k of keys){
      const raw=store.getItem(k);
      if(!raw)continue;
      if(k!==own&&!confirm('Есть незавершённые изменения в другой вкладке. Если она закрыта, восстановить их здесь?')){
        sessionStorage.setItem('krug-ignore:'+k,'1');continue;
      }
      drafts.push({...JSON.parse(raw),key:k,raw});
    }
    return drafts;
  }
  function persist(local=liveRows(),changes){
    if(!baseline)return true;
    try{
      const store=journal(),key=journalKey();
      if(uncertain||(changes?Object.keys(changes).length:dirty(local))){
        const record=JSON.stringify({...compact(baseline,local,changes),conflicted,uncertain});
        store.setItem(key,record);
        if(store===sessionStorage)sessionStorage.setItem(draftKey(),record);
        else sessionStorage.removeItem(draftKey());
      }else{
        store.removeItem(key);sessionStorage.removeItem(draftKey());
      }
      return true;
    }catch{
      notice('Не удалось записать черновик. Не закрывайте страницу. Освободите место и повторите.',true);
      return false;
    }
  }

  // Only collisions introduced after the employee reviewed the schedule are new.
  function checkSchedule(base,local,latest,merged){
    if(typeof bookingsOverlap!=='function')return;
    for(const k of ['bookings','studioBlocks']){
      const active=k==='bookings'?isActiveBooking:isActiveStudioBlock;
      for(const row of local[k]||[]){
        const old=(base[k]||[]).find(x=>x.id===row.id);
        if(core.equal(row,old))continue;
        const candidate=merged[k]?.find(x=>x.id===row.id);
        if(!candidate||!active(candidate))continue;
        for(const other of ['bookings','studioBlocks']){
          const enabled=other==='bookings'?isActiveBooking:isActiveStudioBlock;
          for(const x of latest[other]||[]){
            if(other===k&&x.id===row.id||!enabled(x)||!bookingsOverlap(candidate,x))continue;
            const prior=base[other]?.find(y=>y.id===x.id);
            if(!prior||!enabled(prior)||!bookingsOverlap(row,prior)||!!x.certificateId!==!!prior.certificateId)
              throw Error('Это время уже занято. Выберите другое время или обновите расписание.');
          }
        }
      }
    }
  }
  const remoteWrite=data=>Object.fromEntries(writeCollections.map(k=>[k,clone(data?.[k]||[])]));
  function markBlocked(message,conflict=false){blocked=true;conflicted=conflict;persist();notice('Не сохранено. '+message+' Изменения остались на этом устройстве.',true);}
  function queueRender(changed){if(changed)renderWhenIdle();}

  let readCollections = [];
  let writeCollections = [];
  const baseSaveState = typeof saveState === 'function' ? saveState : null;

  const clone = value => JSON.parse(JSON.stringify(value));
  const token = () => sessionStorage.getItem(TOKEN_KEY) || '';
  const actor = () => {
    try { return typeof currentUser === 'function' ? (currentUser()?.name || 'crm') : 'crm'; }
    catch { return 'crm'; }
  };

  function normalizeCollections(value) {
    return Array.isArray(value) ? value.filter(key => COLLECTIONS.includes(key)) : [];
  }

  function absorbRemote(remote) {
    const permissions = remote?.permissions || {};
    const allowed = normalizeCollections(permissions.read);
    for(const key of readCollections)if(!allowed.includes(key))state[key]=[];
    readCollections = allowed;
    writeCollections = normalizeCollections(permissions.write);
    rememberVersion(remote?.version);
    return remote;
  }

  function snapshot() {
    const result = {};
    writeCollections.forEach(key => { result[key] = clone(Array.isArray(state?.[key]) ? state[key] : []); });
    return result;
  }

  function applySnapshot(remote) {
    if (!remote || typeof remote !== 'object') return false;
    let changed = false;
    if (remote.overview && currentRole()==='manager') {
      changed = JSON.stringify(overview)!==JSON.stringify(remote.overview);
      overview = remote.overview;
    }
    readCollections.forEach(key => {
      if (!Array.isArray(remote[key])) return;
      const next = remote[key];
      if (!core.equal(state[key] || [],next)) {
        state[key] = clone(next);
        changed = true;
      }
    });
    return changed;
  }

  async function request(action, payload = {}) {
    const auth = token();
    if (!auth) return null;
    const response = await fetch(API_URL, {
      method:'POST',signal:typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(20000):undefined,
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${auth}`},
      body:JSON.stringify({action,...payload})
    });
    const result = await response.json().catch(() => ({}));
    if(auth!==token())throw Error('Сессия изменилась. Обновите данные.');
    if (!response.ok || !result.ok) {
      const error = new Error(result.message || 'CRM cloud sync failed');
      error.code = result.error || `HTTP_${response.status}`;
      error.status = response.status;
      if (response.status === 401) setTimeout(() => {
        if(auth===token())window.KrugCrmAuth?.validateSession?.();
      }, 0);
      throw error;
    }
    return result.data;
  }

  function rememberVersion(version) {
    cloudVersion = Number(version || 0);offline=false;lastCheck=Date.now();
    sessionStorage.setItem(VERSION_KEY, String(cloudVersion));
  }

  async function pull({renderAfter=true,force=false} = {}) {
    if (uncertain||!token() || syncing || (!force&&(editing()||dirty()||pushTimer||blocked))) return false;
    syncing=true;const g=generation;
    try {
      const remote=await request('get');
      if(g!==generation||!remote)return false;
      if(!force&&(dirty()||editing()))return false;
      absorbRemote(remote);
      const changed=applySnapshot(remote.data);
      baseline=remoteWrite(remote.data);persist();notice('');
      if(changed&&baseSaveState)baseSaveState();
      if(renderAfter)queueRender(changed);
      document.dispatchEvent(new CustomEvent('krug:cloud-state',{detail:{direction:'pull',version:cloudVersion,changed,read:[...readCollections],write:[...writeCollections]}}));
      return changed;
    }finally{if(g===generation){syncing=false;if(dirty()&&!blocked)schedulePush();}}
  }

  async function push() {
    if(!token()||!bootstrapped||!baseline||blocked||!writeCollections.length)return false;
    if(syncing){schedulePush();return false;}
    if(!dirty()){persist();notice('');return true;}
    syncing=true;const g=generation;
    try{
      for(let attempt=0;attempt<4;attempt++){
        const sent=snapshot(),base=baseline,changes=core.delta(base,sent);
        if(!persist(sent,changes)){blocked=true;return false;}
        notice('Сохраняем изменения…');
        try{
          const remote=await request('put',{expectedVersion:cloudVersion,changes,updatedBy:actor()});
          if(g!==generation||!remote)return false;
          const local=liveRows();absorbRemote(remote);
          const confirmed=remoteWrite(remote.data);
          const merged=core.equal(sent,local)?{result:confirmed,conflicts:[]}:core.mergeSnapshots(sent,local,confirmed);
          const changed=applySnapshot({...remote.data,...merged.result});
          baseline=confirmed;persist();
          if(changed&&baseSaveState)baseSaveState();
          queueRender(changed);
          if(merged.conflicts.length){markBlocked('Одну и ту же запись изменили одновременно. Проверьте данные.',true);return false;}
          notice(dirty()?'Остались изменения для сохранения…':'');
          document.dispatchEvent(new CustomEvent('krug:cloud-state',{detail:{direction:'push',version:cloudVersion,changed:true,receipts:receiptChange(changes),read:[...readCollections],write:[...writeCollections]}}));
          return true;
        }catch(error){
          if(g!==generation)return false;
          if(error.code!=='CRM_STATE_CONFLICT'){retryable=!error.status||error.status>=500;markBlocked(error.message||'Нет связи с сервером.');return false;}
          const latest=await request('get');if(g!==generation)return false;
          const local=snapshot(),confirmed=remoteWrite(latest.data);
          const merged=core.mergeSnapshots(base,local,confirmed);
          checkSchedule(base,local,confirmed,merged.result);
          if(merged.conflicts.length){markBlocked('Эти же данные изменили на другом устройстве. Проверьте конфликт.',true);return false;}
          absorbRemote(latest);
          const changed=applySnapshot({...latest.data,...merged.result});
          baseline=confirmed;persist();if(baseSaveState)baseSaveState();queueRender(changed);
          if(!dirty()){notice('');return true;}
        }
      }
      markBlocked('Слишком много одновременных изменений. Повторите сохранение.');return false;
    }catch(error){if(g===generation)markBlocked(error.message||'Нет связи с сервером.');return false;}
    finally{if(g===generation){syncing=false;if(dirty()&&!blocked)schedulePush();}}
  }
  function schedulePush() {
    if(!dirty()||!token()||!bootstrapped||!baseline||!writeCollections.length)return;
    if(!persist())return false;
    if(blocked)return;
    notice('На устройстве. Ожидается подтверждение сервера…');clearTimeout(pushTimer);
    pushTimer=setTimeout(()=>{pushTimer=null;push().catch(()=>{});},150);
  }
  async function bootstrap() {
    if(bootstrapped||booting||!token()||typeof state==='undefined')return;
    if(window.KrugCrmAuth&&(!connectedUser||connectedUser!==String(currentUser()?.id)+':'+currentRole()))return;
    booting=true;const g=generation;
    const before=initialState ||= sharedSnapshot();
    try{
      const remote=await request('get');if(g!==generation||!remote)return;
      absorbRemote(remote);
      const confirmed=remoteWrite(remote.data),drafts=loadDrafts();
      const local=snapshot(),start=Object.fromEntries(writeCollections.map(k=>[k,before[k]||[]]));
      const initial=core.mergeSnapshots(start,local,confirmed);
      let result=initial.result, conflict=!!initial.conflicts.length,review='';
      for(const draft of drafts){
        if(draft.uncertain){
          const prior=draft.uncertain;
          const changed=core.mergeSnapshots(prior.base,prior.local,confirmed);
          const same=Object.keys(changed.result).every(k=>core.equal(changed.result[k],confirmed[k]));
          if(same)review='Предыдущая операция подтверждена сервером. Проверьте её перед новым вводом.';
          else {
            // Recover the original IDs. Never automatically resubmit an ambiguous form.
            result={...result,...core.mergeSnapshots(prior.base,prior.local,result).result};
            conflict=true;
          }
        }
        const merged=core.mergeSnapshots(draft.base,draft.local,result);
        result={...result,...merged.result};
        conflict ||= !!draft.conflicted || !!merged.conflicts.length;
      }
      try{
        checkSchedule(start,local,confirmed,result);
        for(const draft of drafts)checkSchedule(draft.base,draft.local,confirmed,result);
      }catch{conflict=true}
      baseline=confirmed;bootstrapped=true;initialState=null;
      const changed=applySnapshot({...remote.data,...result});
      conflicted=conflict;
      if(typeof notificationTakeSnapshot==='function')notificationSnapshot=notificationTakeSnapshot();
      if(baseSaveState)baseSaveState();
      if(persist())for(const d of drafts){
        if(d.key&&d.key!==journalKey()&&journal().getItem(d.key)===d.raw)journal().removeItem(d.key);
      }
      queueRender(changed);
      if(conflict)markBlocked('Восстановлен черновик. Проверьте данные перед отправкой.',true);
      else if(dirty())schedulePush();
      else notice('');
      if(review)alert(review);
      document.dispatchEvent(new CustomEvent('krug:cloud-state',{detail:{direction:'bootstrap',version:cloudVersion,changed,read:[...readCollections],write:[...writeCollections]}}));
    }catch(error){if(g===generation)notice('Нет связи с CRM. Данные не подтверждены.');}
    finally{if(g===generation)booting=false;}
  }
  function reset(restart=true) {
    const key=String(currentUser()?.id||'')+':'+String(currentRole());
    if(restart&&key===ownerKey&&(bootstrapped||booting))return;
    if(key!==ownerKey){
      uncertain=null;retryable=false;initialState=connectedUser===key?sharedSnapshot():null;
      pendingRender=false;checking=false;offline=false;savingForm=false;
    }
    ownerKey=key;pendingVersion=0;lastCheck=0;generation++;clearTimeout(pushTimer);pushTimer=null;
    overview=null;syncing=false;bootstrapped=false;booting=false;blocked=false;conflicted=false;baseline=null;
    readCollections=[];writeCollections=[];cloudVersion=0;sessionStorage.removeItem(VERSION_KEY);notice('');
    if(restart!==false&&token())setTimeout(()=>bootstrap().catch(()=>{}),0);
  }

  if (baseSaveState) {
    saveState = function saveStateWithCloudSync(...args) {
      if(token()&&!bootstrapped&&initialState&&!core.equal(initialState,sharedSnapshot())){
        Object.assign(state,clone(initialState));
        notice('Идёт подключение. Дождитесь загрузки и повторите изменение.');
        return false;
      }
      const result = baseSaveState.apply(this, args);
      if(result!==false&&schedulePush()===false){
        blocked=true;
        if(pushTimer)clearTimeout(pushTimer);
        pushTimer=null;
        return false;
      }
      return result;
    };
  }

  document.addEventListener('visibilitychange',()=>refresh(true));
  document.addEventListener('krug:cloud-sync',()=>refresh(true));
  document.addEventListener('krug:crm-auth',reset);
  window.addEventListener?.('online',()=>{
    if(!retryable||conflicted||syncing)return refresh(true);
    retryable=false;blocked=false;
    return push().catch(()=>{});
  });
  window.addEventListener?.('offline',()=>{offline=true;paint()});
  setInterval(()=>refresh(false),15000);
  // The regular version poll discovers updates. Manual refresh and reconnect still force a pull.
  setInterval(()=>{
    if(!bootstrapped&&token()&&!booting)bootstrap().catch(()=>{});
    if(pendingRender&&!editing())renderWhenIdle();
    if(!offline&&pendingVersion>cloudVersion&&!editing()&&!dirty()&&!blocked&&!pushTimer)refresh(true);
    paint();
  },1000);
  setTimeout(()=>{if(!window.KrugCrmAuth)reset()},100);

  async function submit(form,mutate,finish){
    if(!token()){
      if(connectedUser)return alert('Сессия истекла. Войдите снова.');
      const before=sharedSnapshot();
      mutate();
      if(saveState()===false){
        Object.assign(state,before);
        return alert('Не удалось сохранить данные. Форма осталась открытой.');
      }
      finish();return;
    }
    if(savingForm)return;
    if(!bootstrapped||blocked||!writeCollections.length)return alert('Сначала дождитесь подключения к CRM или устраните ошибку сохранения.');
    let ownsLock=false;
    const g=generation,button=form.querySelector('[type=submit]'),label=button?.textContent;
    savingForm=true;form.inert=true;if(button)button.textContent='Сохранение…';
    try{
      for(let i=0;syncing&&i<220;i++)await new Promise(r=>setTimeout(r,100));
      if(g!==generation||syncing||blocked)throw Error('Дождитесь синхронизации и повторите.');
      if(dirty()&&!await push())throw Error('Предыдущее изменение ещё не сохранено.');
      if(g!==generation||dirty())throw Error('Дождитесь сохранения изменений.');
      syncing=true;ownsLock=true;
      const before=snapshot(),original=state;
      let sent;
      try{
        state={...state,...clone(before)};
        mutate();window.KrugPrepareTips?.();captureSettingsSnapshots();
        sent=snapshot();
      }finally{state=original;}
      let base=baseline,version=cloudVersion,remote,changes;
      // Resolve an interrupted operation before submitting anything else.
      const fields=()=>form.elements?JSON.stringify([...new FormData(form)]):JSON.stringify(core.delta(before,sent));
      if(uncertain){
        const latest=await request('get');
        if(g!==generation)return;
        const prior=uncertain,confirmed=remoteWrite(latest.data);
        const merged=core.mergeSnapshots(prior.base,prior.local,confirmed);
        if(merged.conflicts.length)throw Error('Проверьте предыдущую попытку в расписании или продажах.');
        if(Object.keys(merged.result).every(k=>core.equal(merged.result[k],confirmed[k]))){
          if(!form.pending130||prior.fields!==fields()){
            if(!confirm('Сервер уже принял прежние значения. Новые правки не отправлены. Закрыть форму без новых правок и открыть сохранённые данные? Отмена оставит форму открытой.'))
              return;
            finish=form.pending130?.finish||(()=>render());
          }else finish=form.pending130.finish;
          remote=latest;
        }
        uncertain=null;delete form.pending130;persist();
      }
      for(let i=0;!remote&&i<4;i++){
        try{
          if(g!==generation)return;
          changes=core.delta(base,sent);
          uncertain={...compact(base,sent,changes),fields:fields()};
          form.pending130={finish};
          if(!persist()){
            uncertain=null;delete form.pending130;
            throw Object.assign(Error('Не удалось записать операцию на устройство.'),{status:507,local:true});
          }
          remote=await request('put',{expectedVersion:version,changes,updatedBy:actor()});
          break;
        }catch(err){
          if(g!==generation)return;
          if(err.local)throw err;
          if(!err.status||err.status>=500){offline=true;throw err;}
          uncertain=null;delete form.pending130;persist();
          if(err.code!=='CRM_STATE_CONFLICT')throw err;
          const latest=await request('get');
          if(g!==generation)return;
          const next=remoteWrite(latest.data),merged=core.mergeSnapshots(base,sent,next);
          checkSchedule(base,sent,next,merged.result);
          for(const k of ['bookings','payments']){
            for(const row of core.delta(base,sent)[k]?.upsert||[]){
              const old=base[k].find(r=>r.id===row.id);
              if(old&&!core.equal(old,next[k].find(r=>r.id===row.id)))throw Error('Эту запись уже изменили. Сверьте её с актуальной версией.');
            }
          }
          if(merged.conflicts.length)throw Error('Другой сотрудник изменил эту же запись. Сверьте данные перед повторным сохранением.');
          sent=merged.result;base=next;version=Number(latest.version);
        }
      }
      if(!remote||g!==generation)throw Error('Сохранение не подтверждено.');
      uncertain=null;
      absorbRemote(remote);
      const confirmed=remoteWrite(remote.data),local=snapshot();
      const merged=core.mergeSnapshots(before,local,confirmed);
      applySnapshot({...remote.data,...merged.result});baseline=confirmed;
      if(baseSaveState)baseSaveState();persist();
      if(merged.conflicts.length)markBlocked('Проверьте одновременные изменения.',true);
      document.dispatchEvent(new CustomEvent('krug:cloud-state',{detail:{direction:'push',version:cloudVersion,changed:true,receipts:receiptChange(changes||core.delta(before,confirmed)),read:readCollections,write:writeCollections}}));
      delete form.pending130;
      if(button)button.textContent='Сохранено ✓';
      finish();
    }catch(e){
      if(g===generation)alert('Сохранение не подтверждено. '+(e.message||'Проверьте соединение.')+' Форма осталась открытой.');
    }finally{
      if(g===generation&&ownsLock){syncing=false;if(dirty()&&!blocked)schedulePush();}
      if(g===generation)savingForm=false;
      form.inert=false;if(button)button.textContent=label;paint();
    }
  }
  window.KrugCloudState = {
    submit,paint,prepareSession,endSession,
    pull, push, bootstrap, reset, renderWhenIdle,
    ready:()=>bootstrapped,
    hasPending:()=>Boolean(uncertain||dirty()||syncing||blocked),
    async adjustWallet(payload){
      if(!token()||!bootstrapped||syncing||pushTimer||uncertain||dirty()||blocked||!readCollections.includes('walletChanges'))throw Error('Дождитесь синхронизации и повторите.');
      if(payload.version!==cloudVersion)throw Error('Данные изменились. Откройте копилку заново.');
      syncing=true;const g=generation;
      try{
        const remote=await request('walletAdjust',payload);
        if(g!==generation)return;
        absorbRemote(remote);
        applySnapshot(remote.data);baseline=remoteWrite(remote.data);persist();
        if(baseSaveState)baseSaveState();
        render();
      }catch(err){
        if(g!==generation)return;
        if(err.code==='LEDGER_INVALID')throw err;
        if(err.status===409){
          const latest=await request('get');
          if(g!==generation)return;
          absorbRemote(latest);
          applySnapshot(latest.data);baseline=remoteWrite(latest.data);persist();
          if(baseSaveState)baseSaveState();
          render();
          throw Error('Данные изменились. Откройте копилку заново.');
        }
        throw Error('Не удалось подтвердить сохранение. Проверьте историю после обновления.');
      }finally{if(g===generation)syncing=false}
    },
    overview: () => currentRole()==='manager' ? overview : null,
    enabled: () => Boolean(token()),
    version: () => cloudVersion,
    permissions: () => ({read:[...readCollections],write:[...writeCollections]})
  };
})();
