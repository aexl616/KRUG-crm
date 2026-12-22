'use strict';
const webpush = require('web-push');
const {supabaseServer} = require('./supabase-server');
const rpc = (p_action,p_args) => supabaseServer('rpc/krug_phone',{method:'POST',body:JSON.stringify({p_action,p_args})});

function subscription(raw){
  if(typeof raw?.endpoint!=='string'||raw.endpoint.length>1200)return null;
  let url;
  try {url=new URL(raw.endpoint)} catch {return null}
  if(url.origin!=='https://web.push.apple.com'||url.username||url.password||url.pathname.length<2)return null;
  const {p256dh,auth}=raw.keys||{};
  if(!/^[A-Za-z0-9_-]{87}$/.test(p256dh)||!/^[A-Za-z0-9_-]{22}$/.test(auth))return null;
  return {endpoint:url.href,keys:{auth,p256dh}};
}

async function dispatch(ticket){
  const batch=await rpc('take',{ticket});
  if(!batch?.jobs)return;
  const sent=[],expired=[];
  const vapidDetails={subject:'https://krug-crm.vercel.app',...batch.keys};
  await Promise.all(batch.jobs.map(async job=>{
    const sub=subscription(job.sub);
    if(!sub){expired.push(job.device);return}
    try {
      await webpush.sendNotification(sub,JSON.stringify({id:job.id,body:job.message}),
        {vapidDetails,TTL:job.message.startsWith('Запись через')?90:600,timeout:6000,urgency:'high'});
      sent.push(job.id);
    } catch(e){
      if([404,410].includes(e.statusCode))expired.push(job.device);
      else console.warn('phone push failed',Number(e.statusCode)||0);
    }
  }));
  await rpc('ack',{sent,expired});
}

async function manage(session,body){
  if(body.op==='key')return rpc('key',{session,pair:webpush.generateVAPIDKeys()});
  const sub=subscription(body.sub);
  if(!sub||!['status','subscribe','unsubscribe'].includes(body.op))throw Error('INVALID_PHONE');
  return rpc(body.op,{session,sub});
}
module.exports={dispatch,manage};
