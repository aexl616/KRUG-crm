'use strict';
const {createSign}=require('node:crypto');
const sheet='1vhq3M7zmL6Phmm3O-8HwaB3oyJtHUaXw1s8S9Q5BdDk';
const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
async function upload(data){
 const key=process.env.KRUG_RECEIPTS_SERVICE_ACCOUNT;
 if(!key)return 'Нужен доступ сервисного аккаунта Google';
 const {private_key,client_email}=JSON.parse(key);
 const iat=Math.floor(Date.now()/1000),aud='https://oauth2.googleapis.com/token';
 const jwt=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:client_email,scope:'https://www.googleapis.com/auth/spreadsheets',aud,iat,exp:iat+900});
 const assertion=jwt+'.'+createSign('RSA-SHA256').update(jwt).sign(private_key,'base64url');
 const token=await fetch(aud,{method:'POST',body:new URLSearchParams({assertion,grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer'})});
 if(!token.ok)throw Error('Google OAuth');
 const headers={Authorization:'Bearer '+(await token.json()).access_token,'Content-Type':'application/json'};
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+sheet+'/values';
 const read=await fetch(base+'/'+encodeURIComponent('Чеки!A2:I'),{headers});
 if(!read.ok)throw Error('Google read');
 const rows=(await read.json()).values||[],seen=new Set(),updates=[];
 let next=rows.length+2;
 for(const p of data.payments){
  if(!p.id||seen.has(p.id))continue;
  seen.add(p.id);
  const b=data.bookings.find(x=>x.id===(p.tipBookingId||p.bookingId));
  const minutes=String(b?.duration||'1').replace(',','.').match(/[0-9.]+/);
  const end=b?.time?new Date(Date.parse('2000-01-01T'+b.time+':00Z')+Number(minutes?.[0]||1)*(/мин/.test(b.duration)?1:60)*60000).toISOString().slice(11,16):'';
  const i=rows.findIndex(r=>r[0]===p.id),n=i<0?next++:i+2;
  const values=[p.id,p.client||'',p.date,b?.time||'',end,p.service,Number(p.amount),b?.fin11?.method||p.method,p.saleStatus==='cancelled'?'Отменено':'Оплачено'];
  if(JSON.stringify(rows[i])!==JSON.stringify(values))updates.push({range:'Чеки!A'+n+':I'+n,values:[values]});
 }
 rows.forEach((r,i)=>{if(r[0]&&!seen.has(r[0])&&r[8]!=='Отменено')updates.push({range:'Чеки!G'+(i+2)+':I'+(i+2),values:[[0,r[7]||'','Отменено']]})});
 if(updates.length){
  const res=await fetch(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({valueInputOption:'RAW',data:updates})});
  if(!res.ok)throw Error('Google write');
 }
 return 'Синхронизировано';
}
module.exports={upload};
