import {api,kv} from 'sdk';
// Operator-only: invoke using authenticated tgcloud CLI, never from a chat or public endpoint.
export default async function(input) {
  const name=String((await api.getMe()).username).toLowerCase();
  if(input.mode==='preview'){
    if(name==='krug_studio_bot'||!/^https:\/\/app[0-9]+\.tgcloud\.ai\/$/.test(input.appUrl))throw Error('INVALID_PREVIEW_TARGET');
    await kv.set('krug:relay:v1',{mode:'preview',appUrl:input.appUrl});
  }else if(input.mode==='production'){
    if(name!=='krug_studio_bot'||!/^([a-f0-9]{64})$/.test(input.secret))throw Error('INVALID_PRODUCTION_TARGET');
    await kv.set('krug:relay:v1',{mode:'production',secret:input.secret});
  }else if(input.mode==='disabled'){
    await kv.set('krug:relay:v1',{mode:'disabled'});
  }else throw Error('INVALID_MODE');
  return {bot:name,mode:input.mode};
}
