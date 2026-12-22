(()=>{
 const $=id=>document.getElementById(id);
 const tg=window.KrugTelegram;
 const fmt=n=>Number(n).toLocaleString('ru-RU');
 const rail=$('rail');
 const main=document.querySelector("main");
 function fit(){
   main.style.zoom="1";
   for(let i=0;i<4 && main.scrollHeight>main.clientHeight+1;i++) main.style.zoom=String(Number(main.style.zoom)*main.clientHeight/main.scrollHeight*.99);
   const points=$("points");
   points.style.transform="scaleX("+Math.min(1,points.clientWidth/points.scrollWidth)+")";
 }
 new ResizeObserver(fit).observe(document.body);
 document.fonts.ready.then(fit);
 // Decorative only. A stable pseudo-random number follows the Telegram account.
 function cardDigits(user){
   if(!user?.id)return "••••";
   if(user.username?.toLowerCase()==="ae_xl")return "0001";
   let seed=2166136261;
   for(const digit of String(user.id))seed=Math.imul(seed^digit.charCodeAt(0),16777619);
   seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
   return String(2+((seed^(seed>>>16))>>>0)%9998).padStart(4,"0");
 }
 $("digits").textContent=cardDigits(tg.getTelegramUser());
 const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
 function manager(){
   const link=node('a','Написать менеджеру');
   link.href=StudioMode.manager;
   link.onclick=e=>{if(window.Telegram?.WebApp?.openTelegramLink&&tg.isTelegram()){e.preventDefault();Telegram.WebApp.openTelegramLink(link.href)}};
   return link;
 }
 function showVisit(item){
   const box=$('visit');
   box.replaceChildren();
   if(!item){box.append(node('p','Ближайших записей нет'),manager());return}
   box.append(node('small',({request:'ЗАЯВКА · ЖДЁТ ПОДТВЕРЖДЕНИЯ',confirmed:'БЛИЖАЙШАЯ ЗАПИСЬ',in_progress:'СЕЙЧАС В СТУДИИ'})[item.status]||'ЗАПИСЬ'),node('h3',item.service),node('p',item.start+' МСК'));
 }
 function art(index){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 260 70');svg.setAttribute('aria-hidden','true');
   for(let i=0;i<42;i++){
     const line=document.createElementNS(svg.namespaceURI,'path');
     const h=4+26*Math.abs(Math.sin((i+index*5)*.24)*Math.cos(i*.11+index));
     line.setAttribute('d','M'+(6*i+7)+' '+(35-h)+'v'+2*h);line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','3');line.setAttribute('stroke-linecap','round');svg.append(line);
   }
   return svg;
 }
 function offers(services,wallet){
   const rate=Number(wallet?.rate)||1;
   const items=[];
   for(const s of services){
     if(!s.active||s.legacyOnly||!s.publicVisible)continue;
     for(const period of ['regular','morning']){
       const tier=s.priceTiers.find(t=>t.period===period&&t.durationHours>=s.minDurationHours);
       if(!tier?.totalPrice)continue;
       const name=s.publicName||s.name;
       const label=s.isRentalPackage?name:name+' · '+tier.durationHours+' ч'+(period==='morning'?' утром':'');
       items.push({label,price:Math.ceil(tier.totalPrice/rate)});
     }
   }
   if(!items.some(x=>/^мастеринг/i.test(x.label)))items.push({label:'Мастеринг',price:StudioMode.mastering});
   items.sort((a,b)=>a.price-b.price);
   rail.replaceChildren();
   items.forEach(({label,price},i)=>{
     const card=document.createElement('article');
     const amount=wallet?.balance||0;
     const progress=document.createElement('progress');progress.max=price;progress.value=amount;
     progress.setAttribute('aria-label',label);
     const unlocked=wallet?.enabled&&amount>=price;
     card.classList.toggle('ready',Boolean(unlocked));
     const status=!wallet?'':!wallet.enabled?'Списание приостановлено':unlocked?'Бонусов хватает ✓':'Осталось накопить '+fmt(price);
     card.append(node('small',String(i+1).padStart(2,'0')+' / '+items.length),art(i),node('h3',label),node('b',fmt(price)+' бонусов'));
     if(wallet)card.append(progress,node('p',wallet.enabled&&!unlocked?'Не хватает '+fmt(price-amount):status));
     rail.append(card);
   });
   controls();
 }
 function controls(){
   $('prev').disabled=rail.scrollLeft<2;
   $('next').disabled=rail.scrollLeft+rail.clientWidth>=rail.scrollWidth-2;
 }
 rail.onscroll=controls;window.addEventListener('resize',controls);
 for(const [id,direction] of [['prev',-1],['next',1]])$(id).onclick=()=>rail.scrollBy({left:direction*(rail.firstElementChild.offsetWidth+10),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 async function api(path,body){
   const response=await fetch(KrugConfig.API_BASE+'/api/'+path,{signal:AbortSignal.timeout(12000),...(body?{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Init-Data':tg.getInitData()},body:JSON.stringify(body)}:{})});
   const data=await response.json();if(!response.ok||!data.ok)throw Error();return data;
 }
 let last=0;
 async function refresh(){
   if($('refresh').disabled)return;
   $('refresh').disabled=true;last=Date.now();
   const signed=tg.isTelegram();
   const [user,catalog]=await Promise.allSettled([signed?api('bookings/sync',{wallet:true}):null,api('services')]);
   const card=user.value?.wallet;
   if(card&&Number.isFinite(card.balance)){
     $('points').textContent=fmt(card.balance);
     $('rate').textContent='1 бонус = '+fmt(card.rate)+' ₽';
     showVisit(card.nearest);
   }else{
     $('points').textContent='—';
     $('rate').textContent=signed?'Не удалось получить баланс и записи. Обнови или открой бота заново.':'Открой копилку в Telegram';
     const link=node('a','Открыть @krug_studio_bot ↗');link.href='https://t.me/krug_studio_bot';
     $('visit').replaceChildren(link);
   }
   if(catalog.value?.services)offers(catalog.value.services,card);
   else{rail.replaceChildren(node('p','Каталог недоступен. Нажми «Обновить».'));controls()}
   fit();controls();
   $('refresh').disabled=false;
 }
 $('refresh').onclick=refresh;
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-last>5000)refresh()});
 setInterval(()=>{if(!document.hidden&&Date.now()-last>55000)refresh()},60000);
 if(StudioMode.wallet){try{tg.initTelegram(()=>{});tg.showBack(false)}catch{}refresh()}
})();

;(()=>{
 const app=window.Telegram?.WebApp;
 const sensor=app?.Gyroscope;
 if(!StudioMode.wallet || !sensor || !app.isVersionAtLeast?.('8.0'))return;
 const card=document.querySelector('.balance');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let active=false, timer, pitch=0, roll=0, last=0;
 function draw(){
   card.style.setProperty('--pitch',pitch+'deg');
   card.style.setProperty('--roll',roll+'deg');
   card.style.setProperty('--shine',(roll-pitch*.4)*4+'%');
 }
 function reset(){
   clearTimeout(timer);
   pitch=roll=last=0;
   draw();
 }
 function move(){
   const {x,y}=sensor;
   if(!active || !Number.isFinite(x)||!Number.isFinite(y))return;
   const now=performance.now();
   const dt=last?Math.min(80,now-last):33;
   last=now;
   const angle=(screen.orientation?.angle??window.orientation??0)*Math.PI/180;
   const c=Math.cos(angle),s=Math.sin(angle);
   const tilt=(old,speed)=>Math.max(-5,Math.min(5,old*Math.exp(-dt/430)+speed*dt*.019));
   pitch=tilt(pitch,-x*c-y*s);
   roll=tilt(roll,y*c-x*s);
   if(Math.max(Math.abs(pitch),Math.abs(roll))<.08){
     if(timer)reset();
     timer=0;
     return;
   }
   draw();
   clearTimeout(timer);
   timer=setTimeout(reset,220);
 }
 function stop(){
   if(!active)return;
   active=false;
   reset();
   try{sensor.stop()}catch{}
 }
 function sync(){
   if(document.hidden||app.isActive===false||reduced.matches)return stop();
   if(active)return;
   active=true;
   try{sensor.start({refresh_rate:33})}catch{active=false}
 }
 app.onEvent('gyroscopeChanged',move);
 app.onEvent('gyroscopeFailed',()=>{active=false;reset()});
 app.onEvent('activated',sync);
 app.onEvent('deactivated',stop);
 reduced.addEventListener('change',sync);
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('pagehide',stop);
 window.addEventListener('pageshow',sync);
 sync();
})();
