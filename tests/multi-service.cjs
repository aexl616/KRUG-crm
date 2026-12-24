const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const {receiptGroups}=require('../api/_lib/receipts11');
const read=p=>fs.readFileSync(p,'utf8');
const app=read('app.js'),sales=read('sales.js'),noop=()=>{};
const service={id:'work',name:'Час работы',pricingType:'hourly',priceTiers:[{hours:1,totalPrice:1800}]};
const state={payments:[],bookings:[],expenses:[],payouts:[],users:[]};
const ctx={state,document:{addEventListener:noop},window:{},money:String,Krug11:require('../krug11'),escapeSettingsText:String,renderBudget:noop,renderReports:noop,renderPayouts:noop,renderDistributionSettings:noop,renderPayoutSettings:noop,remote:x=>x.id==='remote',serviceById:id=>id==='work'?service:null,calculateHourlyServicePrice:require('../hourly-core').calculateHourlyServicePrice};
vm.createContext(ctx);
for(const name of ['bookingDurationMinutes','combinedMinutes','hourlyDurationLabel']){
 const start=app.indexOf('function '+name+'(');vm.runInContext(app.slice(start,app.indexOf('\nfunction ',start+1)),ctx)
}
vm.runInContext(read('studio11.js'),ctx);ctx.Studio11=ctx.window.Studio11;
vm.runInContext(sales.slice(sales.indexOf('function availableExtras'),sales.indexOf('function withTipForm')),ctx);
const b={id:'session',date:'2026-12-25',time:'10:00',clientId:'1',employeeId:'u1',amount:1200,duration:'1 час',service:'Запись',serviceId:'hourly-recording'};
const data={extraStudio:JSON.stringify([{serviceId:'work',hours:1}]),pay11:'Перевод'};
ctx.applyExtras(data,null,b);
assert.equal(b.amount,3000);assert.equal(ctx.bookingDurationMinutes(b),120);
assert.equal(ctx.combinedMinutes('1 час',JSON.stringify(b.studioLines.slice(1))),120);
state.bookings.push(b);
const p={id:'p',date:b.date,bookingId:b.id,amount:b.amount,method:data.pay11,service:b.service};
state.payments.push(p);
const l=ctx.Studio11.ledger();
assert.equal(l.entries.reduce((n,x)=>n+x.o.fee,0),90000);assert.equal(l.taxes,12000);
const sale={id:'s',date:b.date,clientId:'1',service:'Сведение',amount:3000,method:'Перевод',saleKind:'remote'};
state.payments.push(sale);
const [g]=receiptGroups(state);
assert.equal(g.sum,600000);assert.equal(g.services.length,3);assert.equal(g.slots.get('10:00'),'12:00');
state.payments.reverse();assert.equal(receiptGroups(state)[0].id,g.id);
state.payments.push({...sale,id:'s2',clientId:'2'},{...sale,id:'s3',method:'Наличные'},{...sale,id:'s4',date:'2026-12-26'});
assert.equal(receiptGroups(state).length,4);
sale.saleStatus='cancelled';assert.equal(receiptGroups(state)[0].sum,300000);
