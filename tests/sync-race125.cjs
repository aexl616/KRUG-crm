const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const syncCore=require('../sync-core.js');
const keys=['clients','bookings','payments','expenses','payouts','studioBlocks','rules11','walletChanges'];
const blank=()=>Object.fromEntries(keys.map(k=>[k,[]]));
let state=blank(),server=blank(),version=1,events=[],rendered=0,edit=false,blockedFetch=null,pushes=0;
const storage=new Map([['krug-crm-session-v1','token']]);
const el=()=>({setAttribute(){},append(){},replaceChildren(){},remove(){}});
const alerts=[];let fail=false;
const context={state,alert:s=>alerts.push(s),captureSettingsSnapshots(){},window:{KrugSyncCore:syncCore},currentUser:()=>({id:'owner',name:'AE XL'}),currentRole:()=> 'owner',saveState(){},render(){rendered++},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},document:{querySelector:s=>s.includes('modal-backdrop')&&edit?el():null,activeElement:null,createElement:el,createTextNode:s=>s,body:el(),dispatchEvent:e=>events.push(e),addEventListener(){}},CustomEvent:class{constructor(n,v){this.n=n;this.detail=v.detail}},setTimeout,clearTimeout,setInterval:()=>0,confirm:()=>true,console,fetch:async(url,params)=>{
 const {action,expectedVersion,changes}=JSON.parse(params.body);
 if(action==='put'){if(fail)throw Error('offline');pushes++;if(blockedFetch)await blockedFetch;
 if(expectedVersion!==version)return {ok:false,status:409,json:async()=>({ok:false,error:'CRM_STATE_CONFLICT',message:'conflict'})};
 server={...server,...syncCore.applyDelta(server,changes,keys.slice(0,-1))};version++;
 }
 return {ok:true,status:200,json:async()=>({ok:true,data:{data:structuredClone(server),version,permissions:{read:keys,write:keys.slice(0,-1)}}})};
}};
vm.createContext(context);
vm.runInContext(fs.readFileSync(require.resolve('../crm-cloud-sync.js'),'utf8'),context);
const sync=context.window.KrugCloudState;
const sleep=n=>new Promise(r=>setTimeout(r,n));
(async()=>{
 await sleep(200);assert(sync.ready());
 // pull started before save must not overwrite newly added row
 edit=true;state.bookings.push({id:'local',amount:1200});context.saveState();server.bookings.push({id:'remote',amount:600});version++;
 await sync.pull();await sleep(600);assert.equal(server.bookings.length,2);
 assert.equal(state.bookings.length,2);
 const prev=rendered;sync.renderWhenIdle();assert.equal(rendered,prev);
 edit=false;
 // A second save during a slow in-flight put must survive acknowledgement.
 let release;blockedFetch=new Promise(r=>release=r);
 state.bookings.push({id:'second'});context.saveState();
 await sleep(250);state.bookings.push({id:'third'});context.saveState();
 release();blockedFetch=null;
 await sleep(650);assert.equal(server.bookings.length,4);assert(state.bookings.some(b=>b.id==='third'));
 const form={querySelector:()=>null};let closed=0;
 const add=()=>context.state.bookings.push({id:'staged',amount:900});
 fail=true;await sync.submit(form,add,()=>closed++);
 assert.equal(closed,0);assert(!state.bookings.some(b=>b.id==='staged'));assert(alerts.length);
 fail=false;blockedFetch=new Promise(r=>release=r);
 const save=sync.submit(form,add,()=>closed++);
 await sleep(20);assert.equal(closed,0);assert(!state.bookings.some(b=>b.id==='staged'));
 release();blockedFetch=null;await save;
 assert.equal(closed,1);assert.equal(server.bookings.filter(b=>b.id==='staged').length,1);
 assert.equal(state.bookings.filter(b=>b.id==='staged').length,1);
 // Simultaneous edit of same field stays as unsaved draft, server remains intact.
 server.bookings.find(b=>b.id==='local').amount=1800;version++;
 state.bookings.find(b=>b.id==='local').amount=1500;context.saveState();await sleep(600);
 assert.equal(server.bookings.find(b=>b.id==='local').amount,1800);
 assert.equal(state.bookings.find(b=>b.id==='local').amount,1500);
 assert(sync.hasPending());
 assert([...storage.keys()].some(k=>k.startsWith('krug-crm-pending-v125')));
 console.log('Sync integration passed:',pushes,'push attempts; draft and parallel edits preserved.');
})().catch(err=>{console.error(err);process.exitCode=1});
