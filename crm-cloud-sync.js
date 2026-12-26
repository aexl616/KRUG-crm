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
      const btn=document.createElement('button');btn.type='button';btn.textContent='Повторить';btn.onclick=async()=>{if(syncing)return;if(conflicted){if(!confirm('Сохранить ваши значения в конфликтующих полях? Остальные изменения другого сотрудника сохранятся.'))return;try{const latest=await request('get');const merged=core.mergeSnapshots(baseline,snapshot(),remoteWrite(latest.data));absorbRemote(latest);applySnapshot({...latest.data,...merged.result});baseline=remoteWrite(latest.data);persist();if(baseSaveState)baseSaveState();}catch(e){notice('Не удалось получить актуальные данные. Повторите.',true);return;}}conflicted=false;blocked=false;push().catch(()=>{});};el.append(btn);
      const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Отменить несохранённые изменения';cancel.onclick=async()=>{if(syncing||!confirm('Отменить только локальные несохранённые изменения?'))return;try{await pull({force:true});blocked=false;conflicted=false;}catch(e){notice('Не удалось получить данные. Черновик сохранён.',true);}};el.append(cancel);
    }
  }
  function dirty(){return baseline&&!core.equal(baseline,snapshot());}
  function persist(){
    if(!baseline)return;
    try{if(dirty())sessionStorage.setItem(draftKey(),JSON.stringify({base:baseline,local:snapshot(),conflicted}));else sessionStorage.removeItem(draftKey());}catch{notice('Не удалось сохранить черновик в браузере. Не закрывайте страницу.',true);}
  }
  function savedDraft(){try{return JSON.parse(sessionStorage.getItem(draftKey())||'null');}catch{return null;}}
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
    readCollections = normalizeCollections(permissions.read);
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
      const next = clone(remote[key]);
      if (!core.equal(state[key] || [],next)) {
        state[key] = next;
        changed = true;
      }
    });
    return changed;
  }

  async function request(action, payload = {}) {
    const auth = token();
    if (!auth) return null;
    const response = await fetch(API_URL, {
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${auth}`},
      body:JSON.stringify({action,...payload})
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) {
      const error = new Error(result.message || 'CRM cloud sync failed');
      error.code = result.error || `HTTP_${response.status}`;
      error.status = response.status;
      if (response.status === 401 && auth===token()) setTimeout(() => window.KrugCrmAuth?.validateSession?.(), 0);
      throw error;
    }
    return result.data;
  }

  function rememberVersion(version) {
    cloudVersion = Number(version || 0);
    sessionStorage.setItem(VERSION_KEY, String(cloudVersion));
  }

  async function pull({renderAfter=true,force=false} = {}) {
    if (!token() || syncing || (!force&&(editing()||dirty()||pushTimer||blocked))) return false;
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
        const sent=snapshot(),base=baseline;
        persist();notice('Сохраняем изменения…');
        try{
          const remote=await request('put',{expectedVersion:cloudVersion,state:sent,updatedBy:actor()});
          if(g!==generation||!remote)return false;
          const local=snapshot();absorbRemote(remote);
          const confirmed=remoteWrite(remote.data);
          const merged=core.mergeSnapshots(sent,local,confirmed);
          const changed=applySnapshot({...remote.data,...merged.result});
          baseline=confirmed;persist();
          if(baseSaveState)baseSaveState();
          queueRender(changed);
          if(merged.conflicts.length){markBlocked('Одну и ту же запись изменили одновременно. Проверьте данные.',true);return false;}
          notice(dirty()?'Остались изменения для сохранения…':'');
          document.dispatchEvent(new CustomEvent('krug:cloud-state',{detail:{direction:'push',version:cloudVersion,changed:true,read:[...readCollections],write:[...writeCollections]}}));
          return true;
        }catch(error){
          if(g!==generation)return false;
          if(error.code!=='CRM_STATE_CONFLICT'){markBlocked(error.message||'Нет связи с сервером.');return false;}
          const latest=await request('get');if(g!==generation)return false;
          const local=snapshot(),confirmed=remoteWrite(latest.data);
          const merged=core.mergeSnapshots(base,local,confirmed);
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
    if(!token()||!bootstrapped||!baseline||!writeCollections.length)return;
    persist();
    if(blocked)return;
    clearTimeout(pushTimer);
    pushTimer=setTimeout(()=>{pushTimer=null;push().catch(()=>{});},150);
  }
  async function bootstrap() {
    if(bootstrapped||booting||!token()||typeof state==='undefined')return;
    booting=true;const g=generation;
    const before=Object.fromEntries(COLLECTIONS.map(k=>[k,clone(state[k]||[])]));
    try{
      const remote=await request('get');if(g!==generation||!remote)return;
      absorbRemote(remote);
      const confirmed=remoteWrite(remote.data),draft=savedDraft();
      const local=snapshot(),start=Object.fromEntries(writeCollections.map(k=>[k,before[k]||[]]));
      const initial=core.mergeSnapshots(start,local,confirmed);
      const desired=draft?core.mergeSnapshots(draft.base,draft.local,initial.result):initial;
      baseline=confirmed;bootstrapped=true;
      const changed=applySnapshot({...remote.data,...desired.result});
      if(baseSaveState)baseSaveState();persist();queueRender(changed);
      if(draft?.conflicted||initial.conflicts.length||desired.conflicts.length)markBlocked('Черновик конфликтует с изменениями другого устройства.',true);
      else if(dirty())schedulePush();
      document.dispatchEvent(new CustomEvent('krug:cloud-state',{detail:{direction:'bootstrap',version:cloudVersion,changed,read:[...readCollections],write:[...writeCollections]}}));
    }catch(error){if(g===generation)notice('Нет связи с CRM. Данные не подтверждены.');}
    finally{if(g===generation)booting=false;}
  }
  function reset() {
    const key=String(currentUser()?.id||'')+':'+String(currentRole());
    if(key===ownerKey&&(bootstrapped||booting))return;
    ownerKey=key;generation++;clearTimeout(pushTimer);pushTimer=null;
    overview=null;syncing=false;bootstrapped=false;booting=false;blocked=false;conflicted=false;baseline=null;
    readCollections=[];writeCollections=[];cloudVersion=0;sessionStorage.removeItem(VERSION_KEY);notice('');
    if(token())setTimeout(()=>bootstrap().catch(()=>{}),0);
  }

  if (baseSaveState) {
    saveState = function saveStateWithCloudSync(...args) {
      const result = baseSaveState.apply(this, args);
      schedulePush();
      return result;
    };
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) (bootstrapped ? pull() : bootstrap()).catch(() => {}); });
  document.addEventListener('krug:cloud-sync', () => (bootstrapped ? pull() : bootstrap()).catch(() => {}));
  document.addEventListener('krug:crm-auth', reset);
  setInterval(() => {
    if (!token()) return;
    (bootstrapped ? pull({renderAfter:true}) : bootstrap()).catch(() => {});
  }, 30000);
  setInterval(() => { if (!bootstrapped && token()) bootstrap().catch(() => {}); if(pendingRender&&!editing())renderWhenIdle(); }, 1000);
  setTimeout(reset, 100);

  window.KrugCloudState = {
    pull, push, bootstrap, reset, renderWhenIdle,
    ready:()=>bootstrapped,
    hasPending:()=>Boolean(dirty()||syncing||blocked),
    async adjustWallet(payload){
      if(!token()||!bootstrapped||syncing||pushTimer||dirty()||blocked||!readCollections.includes('walletChanges'))throw Error('Дождитесь синхронизации и повторите.');
      if(payload.version!==cloudVersion)throw Error('Данные изменились. Откройте копилку заново.');
      syncing=true;
      try{
        const remote=absorbRemote(await request('walletAdjust',payload));
        applySnapshot(remote.data);baseline=remoteWrite(remote.data);persist();
        if(baseSaveState)baseSaveState();
        render();
      }catch(err){
        if(err.code==='LEDGER_INVALID')throw err;
        if(err.status===409){
          const latest=absorbRemote(await request('get'));
          applySnapshot(latest.data);baseline=remoteWrite(latest.data);persist();
          if(baseSaveState)baseSaveState();
          render();
          throw Error('Данные изменились. Откройте копилку заново.');
        }
        throw Error('Не удалось подтвердить сохранение. Проверьте историю после обновления.');
      }finally{syncing=false}
    },
    overview: () => currentRole()==='manager' ? overview : null,
    enabled: () => Boolean(token()),
    version: () => cloudVersion,
    permissions: () => ({read:[...readCollections],write:[...writeCollections]})
  };
})();
