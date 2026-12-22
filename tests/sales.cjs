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
