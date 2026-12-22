import {api, fetch, kv} from 'sdk';

const SETTING='krug:relay:v1';
export async function forward(update) {
  if (!Number.isSafeInteger(update?.update_id)) return;
  const config=await kv.get(SETTING);
  if(config?.mode!=='production')return;
  if (typeof config.secret!=='string'||!/^([a-f0-9]{64})$/.test(config.secret)) throw Error('BRIDGE_UNCONFIGURED');
  const bot=await api.getMe();
  if (String(bot.id)!==config.botId||String(bot.username).toLowerCase()!=='stereokrug_bot')throw Error('WRONG_BOT');
  const res=await fetch('https://krug-crm.vercel.app/api/telegram/process?mode=webhook',{
    method:'POST',
    headers:{'Content-Type':'application/json','X-Krug-Serverless-Secret':config.secret},
    body:JSON.stringify(update)
  });
  if(!res.ok)throw Error('CRM_WEBHOOK_'+res.status);
  const data=await res.json();
  if(!data.ok)throw Error('CRM_WEBHOOK_FAILED');
}

export async function settings(){return await kv.get(SETTING);}
