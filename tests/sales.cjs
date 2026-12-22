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
