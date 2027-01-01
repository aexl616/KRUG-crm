// Isolated browser storage. Never contact the live server.
const {chromium}=require(process.argv[2]||'playwright');
const assert=require('node:assert/strict');
const url=require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href;
async function check(browser,width,certificate){
 const page=await browser.newPage({viewport:{width,height:width===390?844:900}});
 const errors=[];
 page.setDefaultTimeout(5000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',async d=>{
  if(!d.message().includes('уже привязан'))errors.push(d.message());
  await d.dismiss();
 });
 await page.route(/^https?:/,r=>r.abort());
 await page.goto(url);
 if(await page.locator('#loginForm').count())await page.locator('#loginForm button[type=submit]').click();
 await page.evaluate(()=>{state.sessionUserId='u1';view='dashboard';render()});
 const form=page.locator('#bookingModalForm');
 const submit=()=>form.locator('[type=submit]').click();
 const snapshot=()=>page.evaluate(()=>({
  bookings:state.bookings.map(b=>b.status),payments:state.payments.map(p=>p.amount),
  valid:Krug11.validateLedger(state),clients:state.clients.length
 }));
 if(certificate){
  const amount=width===390?900:1500;
  await page.evaluate(amount=>{
   const client={id:'qa',name:'Тестовый клиент',telegram:'@test',phone:'',tags:[],status:'Новый'};
   state.clients.push(client);
   state.payments.push({id:'gift',saleKind:'certificate',amount,client:client.name,clientId:client.id,
    service:'Сертификат',saleStatus:'active',certificateCode:'QA2026',date:todayKey(),method:'Перевод',
    fin11:{base:amount,method:'Перевод',rules:state.settings.rules11||Krug11.defaults}});
   render();
  },amount);
  await page.click('[data-activate-cert]');await submit();
  await page.evaluate(()=>{updateBookingStatus(state.bookings[0].id,'отменено');saveState();render()});
  await page.click('[data-activate-cert]');await submit();
  await page.evaluate(()=>updateBookingStatus(state.bookings[0].id,'подтверждено'));
  await page.click('[data-close-cert]');
  await page.click('#krugSaleDialog form [type=submit]');
  assert.deepEqual(await page.evaluate(()=>{
   const visit=state.bookings.at(-1);
   updateBookingStatus(visit.id,'отменено');
   return [canDeleteBooking(visit),deleteBookingSafely(visit.id),state.payments[0].redemption.points,KrugFinance.stats(state).unpaidRevenue];
  }),[false,false,Math.max(0,amount-1200),0]);
  assert.deepEqual(await snapshot(),{bookings:['отменено','завершено'],payments:amount===900?[900,300]:[1500],valid:'',clients:1});
 }else{
  for(let i=0;i<2;i++){
   if(i===0)await page.locator('[data-action=openBookingModal]:visible').last().click();
   else{
    await page.evaluate(()=>{view='calendar';calendarMode='day';render()});
    const back=page.getByText('← К расписанию',{exact:true});
    if(await back.isVisible())await back.click();
    await page.locator('[data-calendar-slot$="|16:00"]').first().click();
   }
   await form.locator('[name=client]').fill('Проверка '+i);
   await form.locator('[name=telegram]').fill('@testcrm'+i);
   await submit();
  }
  await page.evaluate(()=>{
   const a=state.bookings[0];
   updateBookingStatus(a.id,'в процессе');completeBooking(a.id);completeBooking(a.id);
   a.amount=1750;completeBooking(a.id);saveState();
  });
  assert.deepEqual(await snapshot(),{bookings:['завершено','подтверждено'],payments:[1750],valid:'',clients:2});
 }
 assert.deepEqual(await page.evaluate(()=>{
  const manual={id:'manual',date:todayKey(),client:'Клиент <А>',comment:'<b>комментарий</b>',amount:1};
  return [state.payments.some(canDeletePaymentSeparately),canDeletePaymentSeparately(manual),
   renderPaymentRow(manual).includes('&lt;b&gt;комментарий&lt;/b&gt;')];
 }),[false,true,true]);
 if(!certificate){
  for(const section of ['bookings','clients','payments']){
   await page.evaluate(id=>{view=id;render()},section);
   const field=page.locator(section==='bookings'?'#bookingSearchFilter':'#searchPayments');
   assert.equal(await field.inputValue(),'');
   if(section==='payments')assert.equal(await page.locator('.payments-page tbody tr').count(),1);
   await field.pressSequentially('Проверка');
   await field.press('ArrowLeft');
   await field.press('Backspace');
   await field.pressSequentially('к');
   assert.deepEqual(await field.evaluate(e=>[e.value,e.selectionStart,e===document.activeElement]),['Проверка',7,true]);
   await field.fill('НетСовпадений');
   await page.locator('[data-search-reset]').click();
   assert.equal(await field.inputValue(),'');
   if(section==='clients')await field.fill('НетСовпадений');
  }
  await page.evaluate(()=>{selectedBookingId=null;view='calendar';calendarMode='week';render()});
  const position=()=>page.locator('.calendar-grid').evaluate(e=>[e.scrollTop,e.scrollLeft]);
  await page.locator('.calendar-grid').evaluate(e=>{e.scrollTop=975;e.scrollLeft=150});
  const initial=await position();
  for(const action of ['nextCalendarPeriod','prevCalendarPeriod']){
   await page.locator('[data-action='+action+']').first().click();
   assert.deepEqual(await position(),initial);
  }
 }
 const before=await snapshot();
 await page.reload();
 assert.deepEqual(await snapshot(),before);
 if(!certificate){
  await page.evaluate(()=>{
   state.sessionUserId='u1';view='bookings';bookingSearchFilter='';
   for(let i=1;i<=84;i++)state.bookings.push({...state.bookings[0],
     id:'archive-'+i,date:addDays(todayKey(),-i),client:'Архив '+i,clientName:'Архив '+i});
   render();
  });
  const archive=page.locator('.booking-completed');
  const rows=archive.locator('[data-open-booking]');
  assert.equal(await rows.count(),0);
  await archive.locator('summary').click();
  await rows.first().waitFor();
  assert.equal(await rows.count(),40);
  await archive.locator('[data-more-completed]').click();
  assert.equal(await rows.count(),80);
  await archive.locator('[data-more-completed]').click();
  assert.equal(await rows.count(),85);
  await page.locator('#bookingSearchFilter').fill('Архив 84');
  assert.equal(await rows.count(),1);
  await rows.first().click();
  assert.equal(await page.evaluate(()=>selectedBookingId),'archive-84');
  for(const section of ['reports','payouts','budget']){
   await page.evaluate(id=>{view=id;selectedBookingId=null;financePeriod='all';render()},section);
   const detail=page.locator('[data-order-detail]').first();
   assert.equal(await detail.locator('p').count(),0);
   await detail.locator('summary').click();
   await detail.locator('p').first().waitFor();
   const count=await detail.locator('p').count();
   assert.match(await detail.innerText(),/НПД/);
   await detail.locator('summary').click();
   await detail.locator('summary').click();
   assert.equal(await detail.locator('p').count(),count);
  }
 }
 assert.deepEqual(errors,[]);
 await page.close();
 console.log('PASS',width,certificate?'certificate':'bookings','and reload');
}
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CI?{}:{channel:'msedge'})});
 try{for(const width of [390,1440])for(const gift of [false,true])await check(browser,width,gift)}
 finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
