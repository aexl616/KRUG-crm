import {api,EndpointError} from 'sdk';
import {settings} from '../lib/relay.js';
export default async function(input,ctx){
  if((await settings())?.mode!=='preview'||(await api.getMe()).username.toLowerCase()==='krug_studio_bot'||!ctx.initData?.user?.id)throw new EndpointError('Тестовая копилка недоступна');
  return {ok:true,wallet:{balance:2850,rate:1,enabled:true,nearest:null}};
}
