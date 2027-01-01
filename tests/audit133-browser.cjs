// Each page has a new isolated profile. No live API.
const assert=require('node:assert/strict');
const {chromium} = require(process.argv[2] || 'playwright');
const core = require('../sync-core.js');
const url = require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href;
const keys = ['clients','bookings','payments','expenses','payouts','studioBlocks','rules11','walletChanges'];

async function audit(browser) {
  let data, version=1, puts=0,receipts=0;
  function cloud({action,changes,expectedVersion}) {
    if(action==='receipts11'){receipts++;return {ok:true,data:'Синхронизировано'}}
    if(action==='put'){
      puts++;
      if(expectedVersion!==version) return {status:409,error:'CRM_STATE_CONFLICT'};
      data={...data,...core.applyDelta(data,changes,keys.slice(0,-1))};
      version++;
    }
    return {ok:true,data:{data,version,permissions:{read:keys,write:keys.slice(0,-1)}}};
  }
  async function setup(width,id,context=browser,employee='u1') {
    const p=await context.newPage({viewport:{width,height:900},hasTouch:width<600});
    p.setDefaultTimeout(5000);
    await p.route(/^https?:/,r=>r.abort());
    p.on('dialog',async d=>{
      console.log('dialog',d.message());
      if(d.message().includes('в другой вкладке'))await d.accept();
      else await d.dismiss();
    });
    await p.goto(url);
    if(await p.locator('#loginForm').count()) await p.click('#loginForm button[type=submit]');
    await p.evaluate(user=>{state.sessionUserId=user;view='dashboard';render()},employee);
    if(!data) data=await p.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,state[k]||[]])),keys);
    await p.exposeFunction('cloud',body=>employee==='u1'?cloud(body):{
      ok:true,data:{data:{bookings:[]},version,permissions:{read:['bookings'],write:[]}}
    });
    await p.evaluate(id=>{
      window.fetch=async (url,params)=>{
        if(url!='/api/crm-state'||window.down) throw Error('offline');
        const body=JSON.parse(params.body),r=await cloud(body);
        if(window.lost&&body.action==='put') throw Error('lost response');
        return {ok:!!r.ok,status:r.status||200,json:async()=>r};
      };
      sessionStorage.setItem('krug-crm-session-v1',id);
      KrugCloudState.prepareSession(currentUser());
      KrugCloudState.bootstrap();
    },id);
    await p.waitForFunction(()=>KrugCloudState.ready());
    return p;
  }
  async function open(p,i) {
    await p.locator('[data-action=openBookingModal]:visible').last().click();
    const f=p.locator('#bookingModalForm');
    const date=await p.evaluate(()=>addDays(todayKey(),2));
    for(const [k,v] of Object.entries({client:'Клиент '+i,telegram:'@check'+i,date,time:'14:00'}))
      await f.locator('[name='+k+']').fill(v);
    return f;
  }
  async function submit(p,f) {
    await f.locator('[type=submit]').click();
    await p.waitForFunction(()=>!document.querySelector('#bookingModalForm')?.inert);
    console.log('closed',!(await f.count()),'puts',puts,data.bookings.map(x=>[x.client,x.date,x.time]));
  }
  const a=await setup(390,'A'),b=await setup(1440,'B');
  const first=await open(a,1),second=await open(b,2);
  await a.evaluate(()=>window.lost=true);
  await submit(a,first);
  await a.evaluate(()=>window.lost=false);
  await first.locator('[name=time]').fill('16:00');
  await submit(a,first);
  assert.equal(await first.locator('[name=time]').inputValue(),'16:00');
  assert.equal(data.bookings.length,1);
  assert.equal(puts,1);
  await first.locator('[name=time]').fill('14:00');
  await submit(a,first);
  assert.equal(await first.count(),0);
  await submit(b,second);
  assert.equal(data.bookings.length,1);
  assert.equal(await second.count(),1);
  await second.locator('[name=time]').fill('16:00');
  await submit(b,second);
  assert.deepEqual(data.bookings.map(x=>x.time),['14:00','16:00']);
  await a.waitForFunction(()=>document.querySelector('[data-sync130]'));
  const beforeExpenses=receipts;
  assert.ok(beforeExpenses>0);

  await a.evaluate(()=>{window.down=true;view='expenses';expenseFormOpen=true;render()});
  await a.fill('#e-title','Аудит');
  await a.fill('#financeExpenseForm [name=amount]','345');
  await a.click('#financeExpenseForm [type=submit]');
  await a.waitForSelector('#krug-sync-notice button');
  console.log('offline',await a.evaluate(()=>[document.body.innerText.includes('Расход сохранён'),
    document.querySelector('#krug-sync-notice').innerText,state.expenses.length]),data.expenses.length);
  assert.equal(await a.getByText(/Расход сохранён/).count(),0);
  assert.equal(data.expenses.length,0);
  await a.evaluate(()=>{window.down=false;window.dispatchEvent(new Event('online'))});
  await a.waitForFunction(()=>!KrugCloudState.hasPending());
  assert.equal(data.expenses.length,1);
  await b.evaluate(()=>window.dispatchEvent(new Event('online')));
  await b.waitForFunction(()=>state.expenses.length===1);
  console.log('after reconnect',data.expenses.length,await b.evaluate(()=>state.expenses.length));
  assert.equal(receipts,beforeExpenses);
  assert.equal(await a.evaluate(()=>{
    const original=KrugSyncCore.equal;
    let checks=0;
    try{
      KrugSyncCore.equal=(...args)=>{checks++;return original(...args)};
      KrugCloudState.paint();
      return checks;
    } finally {KrugSyncCore.equal=original}
  }),0);

  const counts=()=>b.evaluate(()=>{
    const s=JSON.parse(localStorage['studio-income-app-v1']);
    return ['clients','bookings','expenses'].map(k=>s[k]?.length||0);
  });
  console.log('before logout',await counts());
  await b.locator('[data-action=logout]').first().evaluate(x=>x.click());
  console.log('logout',await counts());
  assert.deepEqual(await counts(),[0,0,0]);
  await b.reload();
  console.log('reload',await counts());
  await b.evaluate(()=>{
    localStorage.removeItem('krug-crm-clean-start-v1');
    localStorage.setItem('studio-income-app-v1',JSON.stringify({clients:[{id:'legacy',name:'Legacy'}]}));
  });
  await b.reload();
  console.log('no marker',await counts());
  assert.equal((await counts())[0],1);

  const context=await browser.newContext();
  const c=await setup(390,'C',context);
  await c.evaluate(()=>{
    window.down=true;
    state.expenses.push({id:'recover',title:'Тест',amount:17,date:todayKey()});
    saveState();
  });
  await c.waitForSelector('#krug-sync-notice button');
  await c.close();
  const engineer=await setup(390,'D',context,'u2');
  assert.deepEqual(await engineer.evaluate(()=>[state.expenses.length,state.bookings.length,state.clients.length]),[0,0,0]);
  await engineer.close();
  const restored=await setup(390,'C',context);
  await restored.waitForFunction(()=>!KrugCloudState.hasPending());
  assert.equal(data.expenses.filter(x=>x.id==='recover').length,1);
  console.log('PASS isolated engineer and expense recovered once in new tab');
  await restored.evaluate(async()=>{
    window.lost=true;
    await KrugCloudState.submit(document.createElement('form'),()=>{
      state.payments.push({id:'once',amount:120,client:'Проверка',date:todayKey()});
    },()=>{});
  });
  assert.equal(await restored.evaluate(()=>KrugCloudState.hasPending()),true);
  await restored.close();
  const again=await setup(390,'C',context);
  assert.equal(await again.evaluate(()=>state.payments.filter(x=>x.id==='once').length),1);
  assert.equal(data.payments.length,1);
  assert.equal(await again.evaluate(()=>KrugCloudState.hasPending()),false);
  console.log('PASS lost payment response reconciled after closing tab');
  const attempts=puts;
  assert.equal(await again.evaluate(async()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key.startsWith('krug-crm-pending-v125:'))throw new DOMException('full','QuotaExceededError');
      return original.call(this,key,value);
    };
    let closed=false;
    try {
      await KrugCloudState.submit(document.createElement('form'),()=>{
        state.payments.push({id:'quota',amount:120,date:todayKey()});
      },()=>{closed=true});
    } finally {Storage.prototype.setItem=original}
    return closed||state.payments.some(x=>x.id==='quota');
  }),false);
  assert.equal(puts,attempts);
  console.log('PASS storage failure prevented write');
  await again.evaluate(()=>{
    window.down=true;
    state.expenses.push({id:'poll',amount:10,title:'Проверка',date:todayKey()});
    saveState();
  });
  await again.waitForFunction(()=>document.querySelector('#krug-sync-notice')?.innerText.includes('offline'));
  await again.evaluate(()=>{window.down=false;document.dispatchEvent(new Event('krug:cloud-sync'))});
  await again.waitForFunction(()=>!KrugCloudState.hasPending());
  assert.equal(data.expenses.filter(x=>x.id==='poll').length,1);
  console.log('PASS recovery via version check without online event');
  await again.evaluate(async()=>{
    KrugCrmAuth.logout();
    const fetchState=window.fetch;
    window.fetch=async (url,options)=>{
      if(url==='/api/crm-auth'){
        const action=JSON.parse(options.body).action;
        if(action==='login')return {ok:true,json:async()=>({ok:true,data:{
          token:'owner-test',user:{id:'u1',name:'Owner',role:'owner'}
        }})};
        if(!window.expired)return {ok:true,json:async()=>({ok:true,data:{users:[]}})};
        return {ok:false,status:401,json:async()=>({ok:false})};
      }
      if(window.expired)return {ok:false,status:401,json:async()=>({ok:false})};
      if(window.slow&&url==='/api/crm-state')await new Promise(r=>window.release=r);
      return fetchState(url,options);
    };
    window.slow=true;
    await KrugCrmAuth.login('test','test');
  });
  await again.waitForFunction(()=>!!window.release);
  assert.deepEqual(await again.evaluate(()=>{
    state.expenses.push({id:'early',amount:42,date:todayKey()});
    const saved=saveState();
    window.slow=false;window.release();
    return [saved,state.expenses.length];
  }),[false,0]);
  await again.waitForFunction(()=>KrugCloudState.ready());
  assert.equal(await again.evaluate(()=>state.expenses.some(x=>x.id==='early')),false);
  await again.evaluate(()=>{window.expired=true;document.dispatchEvent(new Event('krug:cloud-sync'))});
  await again.waitForFunction(()=>!KrugCrmAuth.sessionToken());
  assert.deepEqual(await again.evaluate(()=>[state.expenses.length,state.clients.length,state.payments.length]),[0,0,0]);
  console.log('PASS login, early edit blocked and expired session cleared');
  await context.close();
}
(async()=>{
  const browser=await chromium.launch(process.env.CI?{}:{channel:'msedge'});
  try {await audit(browser)} finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
