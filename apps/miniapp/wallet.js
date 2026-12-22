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
 // Lettering uses a shared 240-unit width so the clip tracks the exact balance ratio.
 const hourPath=[
   'M0 13L23 0H43V76H21V25L0 36Z',
   'M58 0H79V28Q79 35 86 35H96V0H117V76H96V53H79Q58 53 58 33Z',
   'M123 76L141 0H169L187 76H166L163 61H146L143 76Z M149 45H160L155 17Z',
   'M240 30H220V24Q220 17 213 17Q206 17 206 24V52Q206 59 213 59Q220 59 220 52V46H240V55Q240 76 220 76H206Q186 76 186 55V21Q186 0 206 0H220Q240 0 240 21Z'
 ].join(' ');
 const discountPath=[
   'M0 53H20Q20 60 31 60Q43 60 43 48Q43 39 32 39Q24 39 20 44H1L3 0H61V17H21L20 29Q27 24 40 24Q64 24 64 48Q64 76 39 76H23Q0 76 0 53Z',
   'M72 20Q72 0 93 0H117Q138 0 138 20V56Q138 76 117 76H93Q72 76 72 56Z M94 24V52Q94 59 101 59H109Q116 59 116 52V24Q116 17 109 17H101Q94 17 94 24Z',
   'M160 76L207 0H226L179 76Z',
   'M146 14Q146 0 161 0H172Q187 0 187 14V23Q187 37 172 37H161Q146 37 146 23Z M160 15V22Q160 26 166 26Q173 26 173 22V15Q173 11 166 11Q160 11 160 15Z',
   'M199 53Q199 39 214 39H225Q240 39 240 53V62Q240 76 225 76H214Q199 76 199 62Z M213 54V61Q213 65 219 65Q226 65 226 61V54Q226 50 219 50Q213 50 213 54Z'
 ].join(' ');
 function lettering(i,ratio,discount){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   const path=discount?discountPath:hourPath;
   svg.setAttribute('viewBox','-2 -2 244 80');
   svg.setAttribute('role','img');
   svg.setAttribute('aria-label',(discount?'Скидка 50%':'1 час')+' · накоплено '+Math.floor(ratio*100)+'%');
   svg.innerHTML=`<defs><clipPath id="fill-${i}"><rect width="${240*ratio}" height="76"/></clipPath></defs>
     <path d="${path}" fill="currentColor" fill-rule="evenodd" clip-path="url(#fill-${i})"/>
     <path d="${path}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.8"/>`;
   return svg;
 }
 function offers(services,wallet){
   const rate=Number(wallet?.rate)>0?Number(wallet.rate):1;
   function hourPrice(names,fallback){
     const service=services.find(s=>s.active&&!s.legacyOnly&&s.publicVisible&&!s.isRentalPackage&&
       [s.publicName,s.name].some(n=>names.includes(n?.trim().toLowerCase())));
     const price=service?.priceTiers?.find(t=>t.period==='regular'&&Number(t.durationHours)===1)?.totalPrice;
     return Math.ceil((price>0?price:fallback)/rate);
   }
   const items=[
     ['Часы записи',hourPrice(['запись','запись вокала'],1200)],
     ['Аренда',hourPrice(['аренда','аренда студии'],1000)],
     ['Часы работы',hourPrice(['час работы','часы работы'],1800)],
     ['Скидка на сведение',3000]
   ];
   const amount=Math.max(0,Number(wallet?.balance)||0);
   const position=rail.scrollLeft;
   rail.replaceChildren(...items.map(([label,price],i)=>{
     const card=document.createElement('article');
     const unlocked=wallet?.enabled&&amount>=price;
     card.classList.toggle('ready',Boolean(unlocked));
     const status=!wallet?'':!wallet.enabled?'Списание приостановлено':unlocked?'Бонусов хватает ✓':'Не хватает '+fmt(price-amount);
     card.append(node('h3',label),lettering(i,Math.min(1,amount/price),i===3),node('b',fmt(price)+' бонусов'));
     if(status)card.append(node('p',status));
     return card;
   }));
   rail.scrollLeft=position;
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
   offers(catalog.value?.services||[],card);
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
