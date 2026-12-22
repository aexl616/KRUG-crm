const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
test('manager can operate the studio but only see financial overview',()=>{
  const role={currentUser:()=>({id:'m',role:'manager'})};
  vm.runInNewContext(source.slice(source.indexOf('function currentRole()'),source.indexOf('function accessibleBookings()')),role);
  for(const key of ['dashboard','bookings','calendar','clients','finance'])assert.ok(role.canViewSection(key),key);
  for(const key of ['settings','communications','payments','budget','reports','expenses','payouts'])assert.ok(!role.canViewSection(key),key);
  for(const permission of ['canManageEmployees','canEditSettings','canManagePayouts','canViewPayment','isAdmin','isOwner'])assert.ok(!role[permission](),permission);
  assert.ok(role.canViewFinance()&&role.canCreateBooking()&&role.canEditBooking({employeeId:'other'}));
});
