'use strict';

const { supabaseServer } = require('./_lib/supabase-server');
const { readJsonBody, apiError } = require('./_lib/http');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sessionToken(req) {
  const value = String(req.headers.authorization || '');
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function mapError(error) {
  const message = String(error?.message || error?.details?.message || '');
  if (message.includes('SLOT_UNAVAILABLE')) return [409, 'SLOT_UNAVAILABLE', 'Это время комнаты уже занято. Обнови календарь и выбери другое время.'];
  if (message.includes('SUPABASE_SERVER_SECRET_REQUIRED')) return [503, 'SERVER_SECRET_REQUIRED', 'Серверный доступ к базе ещё не настроен.'];
  if (message.includes('CRM_SESSION_INVALID')) return [401, 'CRM_SESSION_INVALID', 'Сессия истекла. Войди снова.'];
  if (message.includes('CRM_FORBIDDEN')) return [403, 'CRM_FORBIDDEN', 'У этой роли нет прав менять общую базу.'];
  if(message.includes('spent points'))return [422,'LEDGER_INVALID','Клиент уже потратил бонусы. Проверьте его баланс.'];
  if(message.includes('reopen before'))return [422,'LEDGER_INVALID','Сначала верните запись в работу, чтобы отменить старые бонусы.'];
  if(message.includes('linked payments'))return [422,'LEDGER_INVALID','У записи остались связанные оплаты. Обратитесь к администратору.'];
  if (message.includes('INVALID_CRM_STATE')) return [400, 'INVALID_CRM_STATE', 'Состояние CRM повреждено.'];
  if (message.includes('CRM_STATE_TOO_LARGE')) return [413, 'CRM_STATE_TOO_LARGE', 'Объём данных CRM слишком большой для синхронизации.'];
  if (message.includes('CRM_STATE_CONFLICT')) {
    const version = Number(message.split(':').pop());
    return [409, 'CRM_STATE_CONFLICT', 'Данные CRM изменились на другом устройстве.', Number.isFinite(version) ? { currentVersion: version } : undefined];
  }
  return [502, 'CRM_STATE_UNAVAILABLE', 'Облачная синхронизация CRM временно недоступна.'];
}

async function rpc(name, payload) {
  return supabaseServer(`rpc/${name}`, { method: 'POST', body: JSON.stringify(payload) });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return apiError(res, 405, 'METHOD_NOT_ALLOWED');
  }
  const body = readJsonBody(req);
  if(body?.action==='phoneDispatch' && UUID_RE.test(body.ticket)){
    try {
      await require('./_lib/owner-push').dispatch(body.ticket);
      return res.status(204).end();
    } catch {return apiError(res,502,'PHONE_UNAVAILABLE')}
  }
  const token = sessionToken(req);
  if (!UUID_RE.test(token)) return apiError(res, 401, 'CRM_SESSION_REQUIRED', 'Войди в CRM.');
  if (!body) return apiError(res, 400, 'INVALID_JSON');
  const action = String(body.action || 'get');

  try {
    let data;
    if(action==='walletAdjust'){
      if(!UUID_RE.test(body.id)||!Number.isSafeInteger(body.delta)||!Number.isSafeInteger(body.version)||typeof body.note!=='string'||typeof body.wallet!=='string')return apiError(res,400,'INVALID_CRM_STATE');
      const snap=await rpc('krug_crm_state_get_session',{p_session:token});
      if(!['admin','owner'].includes(snap.user.role))return apiError(res,403,'CRM_FORBIDDEN');
      const issue=require('../krug11').validateLedger({...snap.data,walletChanges:[...(snap.data.walletChanges||[]),{wallet:body.wallet,delta:body.delta}]});
      if(issue)return apiError(res,422,'LEDGER_INVALID',issue);
      data=await rpc('krug_wallet_adjust',{p_session:token,p_version:body.version,p_id:body.id,p_wallet:body.wallet,p_delta:body.delta,p_note:body.note});
    } else if(action==='receipts11'){
      const snapshot=await rpc('krug_crm_state_get_session',{p_session:token});
      if(!['admin','owner'].includes(snapshot.user.role))return apiError(res,403,'CRM_FORBIDDEN');
      data=await require('./_lib/receipts11').upload(snapshot.data);
    } else if(action==='phone'){
      data=await require('./_lib/owner-push').manage(token,body);
    } else if (['clockGet','clockSave','restoreSession'].includes(action)) {
      data = await rpc('krug_studio_clock', {p_session:token,p_args:{
        action, enabled:body.enabled, grace:body.grace, id:body.id
      }});
    } else if(action==='version'){
      try {
        data=await rpc('krug_crm_state_version',{p_session:token});
      } catch(error) {
        // Keep older deployments usable until the migration is installed.
        if(!/PGRST202|could not find the function|function .* does not exist/i.test([error.code,error.message,error.details?.code].join(' ')))throw error;
        const snap=await rpc('krug_crm_state_get_session',{p_session:token});
        data={version:snap.version};
      }
    } else if (action === 'get') {
      data = await rpc('krug_crm_state_get_session', { p_session: token });
    } else if (action === 'put') {
      const expectedVersion = Number(body.expectedVersion);
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) return apiError(res, 400, 'INVALID_VERSION');
      const snap=await rpc('krug_crm_state_get_session',{p_session:token});
      if(Number(snap.version)!==expectedVersion)return apiError(res,409,'CRM_STATE_CONFLICT','Обновите данные');
      let state = body.state && typeof body.state === 'object' && !Array.isArray(body.state) ? body.state : null;
      if(body.changes){
        try{
          const allowed=snap.permissions.write.filter(k=>k!=='walletChanges');
          state=require('../sync-core').applyDelta(snap.data,body.changes,allowed);
        }catch{return apiError(res,400,'INVALID_CRM_STATE','Проверьте данные операции.')}
      }
      if(state){
        const engine=require('../krug11');
        try{
          if(state.rules11?.length)engine.validate(state.rules11[0]);
          for(const row of [...(state.payments||[]),...(state.bookings||[])]){
            if(row.fin11)engine.validate(row.fin11.rules);
          }
        }catch{return apiError(res,400,'INVALID_CRM_STATE')}
      }
      if (!state) return apiError(res, 400, 'INVALID_CRM_STATE');
      if(['owner','admin'].includes(snap.user.role)){
        const issue=require('../krug11').validateLedger({...snap.data,...state,walletChanges:snap.data.walletChanges});
        if(issue)return apiError(res,422,'LEDGER_INVALID',issue);
      }
      data = await rpc('krug_crm_state_put_session', {
        p_session: token,
        p_expected_version: expectedVersion,
        p_data: state,
        p_updated_by: String(body.updatedBy || 'crm').slice(0, 120)
      });
    } else {
      return apiError(res, 400, 'UNKNOWN_ACTION');
    }
    res.setHeader('Cache-Control', 'no-store, private');
    return res.status(200).json({ ok: true, data });
  } catch (error) {
    const mapped = mapError(error);
    console.error('[KRUG API] crm state failed', action, mapped[1], error.status || error.name || 'Error');
    const [status, code, message, extra] = mapped;
    return apiError(res, status, code, message, extra);
  }
};

