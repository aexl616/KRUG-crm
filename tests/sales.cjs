const assert=require('node:assert/strict');
const F=require('../finance-core.js');
const date='2026-12-23';
const data={users:[{id:'e',name:'Инженер'}],payments:[
{id:'tip',saleKind:'tip',employeeId:'e',amount:1000,tipEmployee:750,tipStudio:250,date},
{id:'remote',saleKind:'remote',amount:3000,date},
{id:'certificate',saleKind:'certificate',amount:5000,date}
],bookings:[],expenses:[],payouts:[]};
const s=F.stats(data,'month',new Date(date+'T12:00:00'));
assert.equal(s.cashIn,9000);assert.equal(s.revenue,3250);assert.equal(s.employees[0].earned,750);assert.equal(s.employeeOutstanding,750);assert.equal(s.employeeEarned,750);assert.equal(s.warnings.filter(w=>w.code==='unlinked_payment').length,0);
console.log('Sales and split tips OK');
const migrationData={users:[{id:'e',name:'Инженер'}],bookings:[],expenses:[],payouts:[],payments:[
{id:'m1',saleKind:'remote',salePaid:true,saleStatus:'done',date,orderAmount:3000,amount:3000,legacyBooking:{id:'b1',date,status:'завершено',employeeId:'e',amount:3000,earningSnapshot:{employeeId:'e',payoutMode:'percent',payoutPercent:30,rounding:0,completedOnly:true}}},
{id:'m2',saleKind:'remote',salePaid:false,saleStatus:'active',date,orderAmount:3500,amount:0,legacyBooking:{id:'b2',date,status:'в процессе',employeeId:'e',amount:3500}}
]};
const migrated=F.stats(migrationData,'month',new Date(date+'T12:00:00'));
assert.equal(migrated.cashIn,3000);assert.equal(migrated.revenue,3000);assert.equal(migrated.employeeEarned,900);assert.equal(migrated.employeeOutstanding,900);
console.log('Migrated paid and unpaid remote orders preserve cash and earnings');
const distribution={rules:{online:{studio:70,employee:30}},wallets:[{id:'studio',name:'Студия'},{id:'employee',name:'Сотрудник'}]};
const order={id:'pre',saleKind:'remote',saleStatus:'active',orderAmount:3500,date};
const pre=F.remoteSaleFinance(order,null,distribution);
const sumWallets=p=>p.distributionSnapshot.allocations.reduce((n,a)=>n+a.amount,0);
assert.equal(pre.amount,3500);assert.equal(pre.salePaid,true);assert.equal(sumWallets(pre),3500);
const done=F.remoteSaleFinance({...pre,saleStatus:'done'},pre,distribution);
assert.equal(done.amount,3500);assert.deepEqual(done.distributionSnapshot,pre.distributionSnapshot);
const cancelled=F.remoteSaleFinance({...done,saleStatus:'cancelled'},done,distribution);
assert.equal(cancelled.amount,0);assert.equal(cancelled.orderAmount,3500);assert.equal(cancelled.salePaid,false);assert.equal(sumWallets(cancelled),0);
const repeated=F.remoteSaleFinance(cancelled,cancelled,distribution);
assert.deepEqual(repeated,cancelled);
const restored=F.remoteSaleFinance({...cancelled,saleStatus:'active'},cancelled,distribution);
assert.deepEqual(restored.distributionSnapshot,pre.distributionSnapshot);assert.equal(restored.amount,3500);
const calc=p=>F.stats({...data,payments:[p]},'month',new Date(date+'T12:00:00'));
assert.equal(calc(pre).cashIn,3500);assert.equal(calc(done).cashIn,3500);assert.equal(calc(cancelled).cashIn,0);assert.equal(calc(cancelled).revenue,0);assert.equal(calc(restored).cashIn,3500);
console.log('Remote prepayment, cancellation and repeated saves OK');
const tip=F.bookingTipPayment({id:'b',date,employeeId:'e',clientId:'c',bookingTip:{amount:1000,employeePercent:75}},null,{rules:{extra:{studio:100}},wallets:[{id:'studio',name:'Студия'}]});
assert.equal(tip.tipStudio,250);assert.equal(tip.tipEmployee,750);assert.equal(tip.bookingId,'');assert.equal(tip.tipBookingId,'b');
assert.equal(F.bookingTipPayment({id:'b',date,employeeId:'e',clientId:'c',bookingTip:{amount:1000,employeePercent:75}},tip,{rules:{extra:{studio:100}},wallets:[{id:'studio',name:'Студия'}]}).id,tip.id);
const c={id:'c'},vis=(date,amount=3000,status='завершено')=>({clientId:'c',date,amount,status});
assert.equal(F.classifyClient(c,[vis('2026-12-22')],date).status,'Новый');
assert.equal(F.classifyClient(c,[vis('2026-12-22'),vis('2026-12-20')],date).status,'Активный');
assert.equal(F.classifyClient(c,[vis('2026-12-22'),vis('2026-12-20'),vis('2026-12-19')],date).status,'Постоянный');
assert.equal(F.classifyClient(c,[vis('2026-12-22'),vis('2026-12-20'),vis('2026-12-19'),vis('2026-12-11'),vis('2026-12-08')],date).status,'VIP');
assert.equal(F.classifyClient(c,[vis('2026-10-01'),vis('2026-12-22',5000,'отменено')],date).status,'Спящий');
assert.equal(F.classifyClient(c,[vis('2026-01-01')],date).status,'Архив');
console.log('Booking tips and automatic client status OK');
