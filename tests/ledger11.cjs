const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const noop=()=>{},state={payments:[{id:'p',saleKind:'remote',saleStatus:'active',employeeId:'u1',amount:6000,method:'Перевод'}],expenses:[],payouts:[],bookings:[]};
const ctx={state,window:{},document:{addEventListener:noop},Krug11:require('../krug11'),escapeSettingsText:String,bookingDurationMinutes:()=>60,renderBudget:noop,renderPayouts:noop,renderReports:noop,renderPayoutSettings:noop,renderDistributionSettings:noop};
vm.runInNewContext(fs.readFileSync('studio11.js','utf8'),ctx);
const ledger=ctx.window.Studio11.ledger;
assert.equal(ledger().reserve,288000);
state.payments[0].saleStatus='done';
assert.equal(ledger().reserve,0);
assert.equal(ledger().balances.ae,316800);
state.expenses.push({tax11:true,amount:100});
assert.equal(ledger().taxes-ledger().paid,14000);
state.payouts.push({wallet11:'ae',amount:1000});
assert.equal(ledger().balances.ae,216800);
state.payments.push({saleKind:'certificate',amount:4000,method:'Перевод',redemption:{lines:[{service:'Аренда',amount:1000,method:'Перевод'},{service:'Запись',amount:1200,method:'Перевод',performer:'ae'}]}});
assert.equal(ledger().cert,172800);
const {generateKeyPairSync}=require('node:crypto');
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
process.env.KRUG_RECEIPTS_SERVICE_ACCOUNT=JSON.stringify({client_email:'test',private_key:privateKey.export({format:'pem',type:'pkcs8'})});
let rows=[],writes=0;
global.fetch=async (url,args)=>{
 if(args.body&&url.endsWith('batchUpdate')){
 const change=JSON.parse(args.body).data[0];
 assert.equal(change.range,'Чеки!A2:I2');rows=change.values;writes++;
 }
 return {ok:true,json:async()=>({values:rows,access_token:'test'})};
};
require('node:test')('Repeated sheet export preserves column J',async()=>{
 const {upload}=require('../api/_lib/receipts11');
 const d={payments:[{id:'a',date:'2026-12-25',amount:2000,method:'Перевод',service:'Аренда'}],bookings:[]};
 await upload(d);await upload(d);assert.equal(writes,1);
});
