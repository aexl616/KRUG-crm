const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const app=fs.readFileSync(require.resolve('../app.js'),'utf8'),sales=fs.readFileSync(require.resolve('../sales.js'),'utf8');
const start=app.indexOf('document.querySelector("#bookingModalForm")?.addEventListener("submit"');
const handler=app.slice(start,app.indexOf('\n  });',start)+6);
const branch=sales.slice(sales.lastIndexOf(' if(session){'),sales.indexOf(' if(old?.sessionBookingId'));
for(const scenario of ['remote','certificate','conflict','invalid','wrongClient']){
 const session={id:'b',clientId:'c',status:'в процессе'};
 const payment={id:'p',saleKind:scenario,clientId:scenario==='wrongClient'?'other':'c',amount:3000};
 const state={bookings:[session],payments:[]};
 let submit,saves=0,closed=false;
 const form={elements:{outcome:{value:'done'}},addEventListener(_,fn){submit=fn},requestSubmit(){submit({target:this,preventDefault(){}})}};
 const ctx={applyCertificate:undefined,session,payment,state,editingBookingId:'b',document:{querySelector:()=>form},FormData:class extends Map{constructor(){super([['id','b']])}},
 bookingFromForm(){if(scenario==='invalid')throw Error('invalid');return {...session,status:'завершено'}},
 canEditBooking:()=>true,isManagerRole:()=>true,canChangeBookingStatus:()=>true,studioConflictsForBooking:()=>scenario==='conflict'?[1]:[],
 confirm:()=>false,alert(){},upsertClientFromBooking(){},currentRole:()=>'owner',paymentFromBooking:b=>({id:'base',bookingId:b.id}),
 saveState(){saves++},render(){},rows:()=>state.payments,d:{close(){closed=true}}};
 vm.runInNewContext(app.slice(app.indexOf('function completeBooking('),app.indexOf('function appendStatusHistory('))+handler+';(()=>{'+branch+'})();',ctx);
 const ok=['remote','certificate'].includes(scenario);
 assert.equal(state.bookings[0].status,ok?'завершено':'в процессе');
 assert.equal(state.payments.length,ok?2:0);
 assert.equal(saves,ok?1:0);
 assert.equal(closed,ok);
 assert.equal(form.pendingSessionSale,undefined);
 if(ok)assert.equal(state.payments[1].sessionBookingId,'b');
}
