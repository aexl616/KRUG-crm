const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const settings=require('../settings-core.js');
test('no automatic accrual even if manual cancellations are payable',()=>{
  const booking={amount:5000,status:'отменено',autoReason:'no_show'};
  const rules={...settings.payoutDefaults,includeCancelled:true};
  const person={id:'a',payoutMode:'percent',payoutPercent:50};
  assert.equal(settings.calculateEmployeeEarning(booking,person,rules),0);
  assert.equal(settings.calculateEmployeeEarning({...booking,autoReason:'expired'},person,rules),0);
});
test('missed appointments stay distinguishable from ordinary cancellations',()=>{
  const ctx=vm.createContext({setInterval(){},statusTitle:s=>s});
  vm.runInContext(fs.readFileSync(require.resolve('../clock.js'),'utf8'),ctx);
  assert.equal(ctx.studioStatus({status:'отменено',autoReason:'no_show'}),'Не пришёл');
  assert.equal(ctx.studioStatus({status:'отменено',autoReason:'expired'}),'Истекла заявка');
  assert.equal(ctx.studioStatus({status:'в процессе',autoReason:'no_show'}),'в процессе');
});
