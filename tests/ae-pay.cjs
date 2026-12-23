const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../settings-core.js'), F=require('../finance-core.js');
const owner={id:'u1',name:'AE XL',role:'owner',payoutPercent:0};
const date='2026-12-23';
const report=(bookings=[],payments=[],payouts=[])=>F.stats({users:[owner],bookings,payments,payouts,expenses:[]},'month',new Date(date+'T12:00:00'));
const dist={wallets:[{id:'a',name:'общак'},{id:'b',name:'AE XL'},{id:'c',name:'Звукореж'}],rules:{online:{a:50,b:20,c:30},recording:{a:60,b:15,c:25}}};
test('Studio pay follows hours, status and service, separate from ownership',()=>{
 for(const [serviceId,duration,wage] of [['hourly-recording','3 часа',900],['svc-podcast-record','30 мин',300],['svc-work-hour','2 часа',1200],['hourly-rent','4 часа',0]]){
  const b={id:'job',employeeId:'u1',serviceId,duration,status:'завершено',amount:3300,date};
  b.earningSnapshot=S.studioRule(b);
  assert.equal(report([b]).employeeOutstanding,wage);
  for(const status of ['заявка','в процессе','отменено'])assert.equal(report([{...b,status}]).employeeOutstanding,0);
  const a=S.studioAllocation(S.distributionSnapshot(3300,'recording',dist),wage);
  assert.equal(F.sum(a.allocations),3300);
  assert.equal(a.allocations.find(x=>x.walletId==='studio-pay-u1')?.amount||0,wage);
  assert.ok(a.allocations.find(x=>x.name==='AE XL').amount>0);
 }
});
test('Remote prepayment reserves 40%, delivery releases it once to payroll, cancellation reverses it',()=>{
 const active=F.remoteSaleFinance({id:'s',date,employeeId:'u1',saleKind:'remote',saleStatus:'active',amount:3500},null,dist);
 const done=F.remoteSaleFinance({...active,saleStatus:'done',deliveredOn:date},active,dist);
 const cancelled=F.remoteSaleFinance({...done,saleStatus:'cancelled'},done,dist);
 for(const [p,cash,earned,reserve] of [[active,3500,0,1400],[done,3500,1400,1400],[cancelled,0,0,0]]){
  const r=report([],[p]);assert.equal(r.cashIn,cash);assert.equal(r.employeeEarned,earned);assert.equal(r.obligationsReserve,reserve);
  assert.equal(r.employees[0].available,earned);assert.equal(F.sum(p.distributionSnapshot.allocations),cash);
  assert.equal(p.distributionSnapshot.allocations.filter(a=>a.walletId==='studio-pay-u1').length,1);
 }
 assert.equal(report([],[done],[{employeeId:'u1',amount:400,status:'Выплачено',paidAt:date}]).employeeOutstanding,1000);
});
