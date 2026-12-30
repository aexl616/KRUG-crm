const assert=require('node:assert/strict');
const finance=require('../finance-core.js');
const now=new Date(2024,2,31,12);
const data={
  payments:[{date:'2024-03-01',amount:1200},{date:'2024-03-31',amount:300},{date:'2024-02-29',amount:500}],
  expenses:[{date:'2024-03-02',amount:200.1}],
  payouts:['Выплачено','Отменено','Запланировано'].map(status=>({status,paidAt:'2024-03-03T11:00:00Z',amount:100}))
};
for(const day of [1,2,3,10,11,14,31]){
  const stats=finance.stats(data,'month',new Date(2024,2,day,12));
  const flow=finance.monthFlow(data,stats.period,stats.asOf);
  const last=flow.days.at(-1);
  assert.equal(last.net,stats.netCash);
  assert.equal(last.received,stats.cashIn);
  assert.equal(last.spent,finance.amount(stats.expenses+stats.payoutsPaid));
  assert.equal(flow.days.length,day<11?19+day:day-10);
}
const march=finance.monthFlow(data,finance.periodRange('month',now),'2024-03-31');
assert.equal(march.count,21);
assert.equal(march.delta,-1199.9);
assert.equal(finance.periodRange('month',new Date(2026,0,10)).start,'2025-12-11');
assert.equal(finance.periodRange('month',new Date(2026,0,11)).end,'2026-02-10');
assert.equal(march.days.at(-1).net,300);
assert.equal(finance.monthFlow(data,finance.periodRange('week',now),'2024-03-31'),null);
console.log('monthly flow OK');
