import {api} from 'sdk';
import {forward,settings} from '../lib/relay.js';
export default async function (message,ctx) {
  if(message?.chat?.type!=='private'||message?.from?.is_bot||message.chat.id!==message?.from?.id)return;
  const config=await settings();
  if(config?.mode==='production')return forward(ctx.update);
  if(config?.mode!=='preview'||message.text?.split(/\s/)[0].split('@')[0]!=='/start')return;
  // Only an explicitly configured preview bot may respond with preview content.
  if(['krug_studio_bot','stereokrug_bot'].includes((await api.getMe()).username.toLowerCase()))throw Error('PREVIEW_ON_PRODUCTION');
  await api.sendMessage({chat_id:message.chat.id,text:'КРУГ · Тестовая копилка. Все данные демонстрационные.',
    reply_markup:{inline_keyboard:[[{text:'Открыть копилку',web_app:{url:config.appUrl}}]]}});
}
