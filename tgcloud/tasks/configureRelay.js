import {api,kv} from 'sdk';
export default async function(input) {
 const bot=await api.getMe(),name=String(bot.username).toLowerCase();
 if(input.mode==='preview'){
   if(['krug_studio_bot','stereokrug_bot'].includes(name)||!/^https:\/\/app[0-9]+\.tgcloud\.ai\/$/.test(input.appUrl))throw Error('INVALID_PREVIEW_TARGET');
   await kv.set('krug:relay:v1',{mode:'preview',appUrl:input.appUrl});
 }else if(input.mode==='production'){
   if(name!=='stereokrug_bot'||String(bot.id)!=='9281398159'||!/^([a-f0-9]{64})$/.test(input.secret)||input.appUrl!=='https://app9281398159.tgcloud.ai/')throw Error('INVALID_PRODUCTION_TARGET');
   await api.setMyCommands({commands:[{command:'start',description:'Открыть КРУГ'},{command:'settings',description:'Настройки уведомлений'},{command:'marketing_on',description:'Подписаться на новости'},{command:'marketing_off',description:'Отключить новости'}]});
   await api.setChatMenuButton({menu_button:{type:'web_app',text:'Мои бонусы',web_app:{url:input.appUrl}}});
   await kv.set('krug:relay:v1',{mode:'production',botId:String(bot.id),secret:input.secret,appUrl:input.appUrl});
 }else if(input.mode==='disabled')await kv.set('krug:relay:v1',{mode:'disabled'});
 else throw Error('INVALID_MODE');
 return {bot:name,mode:input.mode};
}
