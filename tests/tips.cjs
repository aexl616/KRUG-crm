const assert=require('node:assert/strict');
const F=require('../finance-core.js');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require.resolve('../sales.js'),'utf8');
const distribution={rules:{record:{a:60,b:20,pay:20}},wallets:[{id:'a',name:'Аренда'},{id:'b',name:'Общак'},{id:'pay',name:'Звукореж'}]};
const booking={id:'session',date:'2026-12-23',employeeId:'e',serviceCategoryId:'record',status:'завершено',bookingTip:{amount:1000,employeePercent:20}};
assert.deepEqual(F.tipSplit(1.01,50),{studio:0.5,employee:0.51});
for(const pct of [0,20,99,100]){
 const p=F.bookingTipPayment({...booking,bookingTip:{amount:1000,employeePercent:pct}},null,distribution);
 const s=F.stats({users:[{id:'e',name:'AE XL'}],payments:[p],bookings:[],expenses:[],payouts:[]},'month',new Date('2026-12-23T12:00:00'));
 assert.equal(s.cashIn,1000);
 assert.equal(s.revenue,1000-pct*10);
 assert.equal(s.studioTips,s.revenue);
 assert.equal(s.employeeEarned,pct*10);
 assert.deepEqual(p.distributionSnapshot.allocations.map(a=>a.amount),pct===100?[]:[s.revenue*.75,s.revenue*.25]);
}
const ctx={paidTip:()=>null,KrugFinance:F,allowed:()=>true,esc:String,money:String,selectedStudioBlockId:null,selectedBookingId:booking.id,state:{bookings:[booking],settings:{distribution},payments:[]},renderBookingCard:()=>'</span><span class="crm-booking-service">',renderBookingDetailsPanel:()=>'<div class="krug-booking-facts">',renderCalendarBooking:()=>'<strong>Имя</strong>'};
ctx.rows=()=>ctx.state.payments;
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
vm.runInNewContext(section('function tipText','const listBase')+section('const cal=renderCalendarBooking;','// Filter only')+section('function syncBookingTipPayments','const saleSave'),ctx);
assert.match(ctx.renderBookingDetailsPanel(),/Студии 800 · Сотруднику 200/);
assert.match(ctx.renderCalendarBooking(booking),/\+1000/);
assert.match(ctx.renderBookingCard(booking),/Чаевые/);
ctx.syncBookingTipPayments();
booking.bookingTip.amount=500;
ctx.syncBookingTipPayments();
assert.equal(ctx.state.payments.length,1);
assert.equal(ctx.state.payments[0].tipStudio,400);
booking.status='отменено';
ctx.syncBookingTipPayments();
assert.equal(ctx.state.payments.length,0);
assert.doesNotMatch(ctx.renderBookingCard(booking),/Чаевые/);
const service={id:'p',bookingId:booking.id,amount:1200};
const gratuity={id:'t',tipBookingId:booking.id,amount:300,tipPercent:20};
ctx.state.payments=[service,gratuity];
Object.assign(ctx,{document:{addEventListener(){}},editingPaymentId:'p',paymentForBooking:()=>service,
 renderPayments:()=>'<form id="paymentForm" class="form-grid">',
 filteredPayments:ctx.rows,renderPaymentRow:p=>'<td><strong>'+p.amount+'</strong></td>'});
vm.runInNewContext(section('function paidTip','function tipText'),ctx);
const table=ctx.rows().map(ctx.renderPaymentRow).join('');
assert.match(table,/Услуга 1200.*Чаевые \+300.*Итого 1500/);
assert.equal((table.match(/<td>/g)||[]).length,1);
assert.match(ctx.renderPayments(),/Итого 1500/);
assert.match([gratuity].map(ctx.renderPaymentRow).join(''),/300/);
assert.equal(service.amount,1200);
