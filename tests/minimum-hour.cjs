const assert=require('node:assert/strict');
const {minimumHourlySettlement:quote}=require('../hourly-core.js');
for(const [id,rate] of [['hourly-recording',1200],['hourly-rent',1000],['svc-work-hour',1800],['svc-podcast-record',1200]]){
 const service={id,pricingType:'hourly',priceTiers:[{hours:1,totalPrice:rate}]};
 for(const n of [1,15,30,59]){
  const result=quote(service,n,null,null);
  assert.equal(result.amount,rate);assert.equal(result.duration,'1 час');assert.equal(result.actualDurationMinutes,n);assert.equal(result.billableMinutes,60);
 }
 assert.equal(quote(service,60),null);
 assert.equal(quote(service,0),null);
 assert.equal(quote(service,90),null);
 assert.equal(quote(service,30,{serviceId:id,amount:rate+100},1).amount,rate+100);
 assert.equal(quote(service,30,{serviceId:id,amount:rate*3},3).amount,rate);
}
assert.equal(quote({pricingType:'fixed',price:3000},30),null);
console.log('Minimum hourly session: price, actual minutes and historical one-hour rate OK');
