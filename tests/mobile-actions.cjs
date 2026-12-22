const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../mobile.js'),'utf8');
const mount=source.slice(source.indexOf('  function mountQuickActions'),source.indexOf('  function update()'));
function fixture(booking,sale){
  let add,dialog,clicked=[];
  function element(){return {children:[],setAttribute(k,v){this[k]=v},append(...nodes){this.children.push(...nodes)},showModal(){this.open=true},close(){this.open=false;this.onclose()},getBoundingClientRect(){return {left:20,top:50,right:300,bottom:170}}}}
  const calendar={after(node){add=node}};
  const nav={querySelector(q){return q.includes('calendar')?calendar:add},after(node){dialog=node}};
  const target=name=>({isConnected:true,click(){assert.equal(dialog.open,false);clicked.push(name)}});
  const root={querySelector(q){
    if(q==='.krug-mobile-tabs')return nav;
    if(q.includes('openBookingModal'))return booking?target('booking'):null;
    if(q.includes('data-krug-sale'))return sale?target('sale'):null;
  }};
  const run=vm.runInNewContext(mount+';mountQuickActions',{root,document:{createElement:element}});
  run();const first=add;run();assert.equal(add,first);
  return {add,dialog,clicked};
}
test('Mobile quick actions close before opening the existing booking or sale',()=>{
 const {add,dialog,clicked}=fixture(true,true);
 assert.equal(dialog.children.length,2);
 for(const button of dialog.children){add.onclick();assert.equal(add['aria-expanded'],'true');button.onclick();assert.equal(add['aria-expanded'],'false')}
 assert.deepEqual(clicked,['booking','sale']);
 add.onclick();dialog.onclick({target:dialog,clientX:12,clientY:44});assert.equal(dialog.open,false);
});
test('Restricted roles only see available actions',()=>{
 assert.equal(fixture(true,false).dialog.children.length,1);
 assert.equal(fixture(false,false).add,undefined);
});
