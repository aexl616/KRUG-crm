(function(root){
'use strict';
const nick=v=>String(v||'').trim().replace(/^@+/,'').toLowerCase();
const name=v=>String(v||'').trim().toLowerCase();
function match(clients,id,n,t){
 const tg=nick(t);
 if(tg){
  const found=clients.filter(c=>nick(c.telegram)===tg);
  if(found.length)return found.find(c=>c.id===id)||found[0];
  const selected=clients.find(c=>c.id===id);
  return selected&&!nick(selected.telegram)&&name(selected.name)===name(n)?selected:null;
 }
 const selected=clients.find(c=>c.id===id&&name(c.name)===name(n));
 if(selected)return selected;
 const matches=clients.filter(c=>name(c.name)===name(n)&&name(n));
 return matches.length===1?matches[0]:null;
}
function bind(form,config={}){
 const e=form.elements,n=e[config.name||'client'],t=e[config.telegram||'telegram'],id=e[config.id||'selectedClientId'];
 if(!n||!t||!id||n.dataset.clientBound)return;
 n.dataset.clientBound='1';
 const clients=()=>state.clients.filter(c=>c.id&&canViewClient(c));
 const notify=()=>{if(config.onSelect)config.onSelect(id.value);};
 function select(c){id.value=c.id;n.value=c.name;t.value=c.telegram||'';notify();}
 function resolve(field){
  const pool=clients(),v=field===t?nick(t.value):name(n.value);
  const hits=pool.filter(c=>field===t?nick(c.telegram)===v:name(c.name)===v);
  if(v&&hits.length===1){select(hits[0]);return;}
  if(v&&hits.length>1&&hits.some(c=>c.id===id.value))return;
  id.value='';notify();
 }
 for(const field of [n,t]){
  field.removeAttribute('list');field.autocomplete='off';
  const wrap=document.createElement('div');wrap.className='client-picker krug-client-picker';field.before(wrap);wrap.append(field);
  const toggle=document.createElement('button');toggle.type='button';toggle.className='krug-client-toggle';toggle.textContent='⌄';toggle.setAttribute('aria-label','Выбрать клиента');wrap.append(toggle);
  const box=document.createElement('div');box.className='client-suggestions';wrap.append(box);
  let all=false;
  function show(){
   let q=all?'':name(field.value).replace(/^@/,'');
   const hits=clients().filter(c=>!q||name(c.name).includes(q)||nick(c.telegram).includes(q));
   box.replaceChildren();box.classList.toggle('open',hits.length>0);
   for(const c of hits){
    const button=document.createElement('button');button.type='button';button.className='client-suggestion';
    const title=document.createElement('span');title.textContent=c.name;
    const sub=document.createElement('small');sub.textContent=c.telegram||'Без Telegram';button.append(title,sub);box.append(button);
    button.addEventListener('pointerdown',event=>event.preventDefault());
    button.onclick=()=>{select(c);box.classList.remove('open');field.focus();box.classList.remove('open');};
   }
  }
  field.addEventListener('focus',()=>{all=false;show()});
  field.addEventListener('input',()=>{all=false;if(clients().some(c=>c.id===id.value))(field===n?t:n).value='';id.value='';notify();show()});
  field.addEventListener('change',()=>resolve(field));
  field.addEventListener('blur',()=>setTimeout(()=>{if(!wrap.contains(document.activeElement))box.classList.remove('open')},150));
  field.addEventListener('keydown',event=>{if(event.key==='Escape'){box.classList.remove('open');event.stopPropagation()}if(event.key==='ArrowDown'){event.preventDefault();all=true;show();box.querySelector('button')?.focus()}});
  toggle.onclick=()=>{if(box.classList.contains('open'))box.classList.remove('open');else{all=true;show()}};
  wrap.addEventListener('focusout',()=>setTimeout(()=>{if(!wrap.contains(document.activeElement))box.classList.remove('open')},150));
 }
 const initial=clients().find(c=>c.id===id.value);
 if(initial)select(initial);
 return {select};
}
const api={nick,match,bind};
if(typeof module!=='undefined')module.exports=api;else root.KrugClientPicker=api;
})(typeof globalThis==='undefined'?this:globalThis);
