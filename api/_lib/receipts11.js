'use strict';
const {createSign}=require('node:crypto');
const sheet='1vhq3M7zmL6Phmm3O-8HwaB3oyJtHUaXw1s8S9Q5BdDk';
const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
function receiptGroups(data){
 const groups=new Map(),seen=new Set();
 for(const p of data.payments){
  if(!p.id||seen.has(p.id)||p.salePaid===false||p.saleStatus==='cancelled')continue;
  seen.add(p.id);
  const link=p.bookingId||p.tipBookingId||p.sessionBookingId;
  const b=link&&data.bookings.find(x=>x.id===link);
  const method=p.fin11?.method||((p.tipBookingId||p.bookingId)&&b?.fin11?.method)||p.method;
  const client=p.clientId||b?.clientId;
  const key=client&&p.date&&['Перевод','Наличные','Юрлицо'].includes(method)?'day-'+require('node:crypto').createHash('sha256').update(JSON.stringify([client,p.date,method,method==='Наличные'&&!!(p.fin11||b?.fin11)?.company])).digest('hex').slice(0,32):p.id;
  if(!groups.has(key))groups.set(key,{id:key,ids:[],client:p.client||b?.client||'',date:p.date,method,services:[],sum:0,slots:new Map()});
  const g=groups.get(key);
  g.ids.push(p.id);g.sum+=Math.round(Number(p.amount)*100);
  if(p.bookingId&&b?.studioLines?.length)g.services.push(...b.studioLines.map(x=>x.service+' ('+x.duration+')'));
  else g.services.push(p.service+(p.bookingId&&b?.duration?' ('+b.duration+')':''));
  if(b?.time&&b.date===p.date){
   const dur=String(b.duration||'1').replace(',','.');
   const mins=Number(dur.match(/[0-9.]+/)?.[0]||1)*(/мин/.test(dur)?1:60);
   const end=new Date(Date.parse('2000-01-01T'+b.time.slice(0,5)+':00Z')+mins*60000).toISOString().slice(11,16);
   g.slots.set(b.time,end);
  }
 }
 return [...groups.values()];
}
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
 for(const g of receiptGroups(data)){
  let i=rows.findIndex(r=>r[0]===g.id);
  if(i<0)i=rows.findIndex(r=>g.ids.includes(r[0]));
  const n=i<0?next++:i+2,slots=[...g.slots].sort();
  seen.add(g.id);
  if(i>=0)seen.add(rows[i][0]);
  const values=[g.id,g.client,g.date,slots.map(x=>x[0]).join(', '),slots.map(x=>x[1]).join(', '),g.services.join(' + '),g.sum/100,g.method,'Оплачено'];
  if(JSON.stringify(rows[i])!==JSON.stringify(values))updates.push({range:'Чеки!A'+n+':I'+n,values:[values]});
 }
 rows.forEach((r,i)=>{if(r[0]&&!seen.has(r[0])&&r[8]!=='Отменено')updates.push({range:'Чеки!G'+(i+2)+':I'+(i+2),values:[[0,r[7]||'','Отменено']]})});
 if(updates.length){
  const res=await fetch(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({valueInputOption:'RAW',data:updates})});
  if(!res.ok)throw Error('Google write');
 }
 return 'Синхронизировано';
}
module.exports={upload,receiptGroups};
