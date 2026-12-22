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
 // Draw the same condensed lettering across Telegram WebViews.
 const glyphs={
   1:[43,'M0 13L23 0H43V76H21V25L0 36Z'],
   2:[62,'M0 27V21Q0 0 22 0H41Q62 0 62 21Q62 36 48 43L24 59H62V76H0V62Q0 52 11 45L36 29Q42 26 42 21Q42 16 32 16Q20 16 20 24V27Z'],
   3:[62,'M0 24Q0 0 22 0H41Q61 0 61 19Q61 32 51 37Q62 40 62 55Q62 76 41 76H21Q0 76 0 51H20Q20 60 31 60Q42 60 42 53Q42 46 34 46H21V30H34Q41 30 41 23Q41 16 31 16Q20 16 20 24Z'],
   4:[65,'M0 45L24 0H45L22 44H38V25H58V44H65V60H58V76H38V60H0Z'],
   5:[64,'M0 53H20Q20 60 31 60Q43 60 43 48Q43 39 32 39Q24 39 20 44H1L3 0H61V17H21L20 29Q27 24 40 24Q64 24 64 48Q64 76 39 76H23Q0 76 0 53Z'],
   6:[62,'M61 23H41Q41 16 31 16Q20 16 20 25V33Q26 27 39 27Q62 27 62 50Q62 76 41 76H22Q0 76 0 54V23Q0 0 23 0H40Q61 0 61 23Z M20 51Q20 60 31 60Q42 60 42 51Q42 42 31 42Q20 42 20 51Z'],
   Ч:[59,'M0 0H21V28Q21 35 28 35H38V0H59V76H38V53H21Q0 53 0 33Z'],
   А:[64,'M0 76L18 0H46L64 76H43L40 61H23L20 76Z M26 45H37L32 17Z'],
   С:[54,'M54 30H34V24Q34 17 27 17Q20 17 20 24V52Q20 59 27 59Q34 59 34 52V46H54V55Q54 76 34 76H20Q0 76 0 55V21Q0 0 20 0H34Q54 0 54 21Z'],
   О:[58,'M0 21Q0 0 21 0H37Q58 0 58 21V55Q58 76 37 76H21Q0 76 0 55Z M20 24V52Q20 59 29 59Q38 59 38 52V24Q38 17 29 17Q20 17 20 24Z'],
   В:[58,'M0 0H37Q57 0 57 19Q57 32 47 37Q58 41 58 55Q58 76 37 76H0Z M20 16V30H30Q37 30 37 23Q37 16 30 16Z M20 46V60H31Q38 60 38 53Q38 46 31 46Z']
 };
 const discountPath=[
   glyphs[5][1],
   'M72 20Q72 0 93 0H117Q138 0 138 20V56Q138 76 117 76H93Q72 76 72 56Z M94 24V52Q94 59 101 59H109Q116 59 116 52V24Q116 17 109 17H101Q94 17 94 24Z',
   'M160 76L207 0H226L179 76Z',
   'M146 14Q146 0 161 0H172Q187 0 187 14V23Q187 37 172 37H161Q146 37 146 23Z M160 15V22Q160 26 166 26Q173 26 173 22V15Q173 11 166 11Q160 11 160 15Z',
   'M199 53Q199 39 214 39H225Q240 39 240 53V62Q240 76 225 76H214Q199 76 199 62Z M213 54V61Q213 65 219 65Q226 65 226 61V54Q226 50 219 50Q213 50 213 54Z'
 ].join(' ');
 function lettering(i,ratio,hours){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   const label=hours?hours+' '+(hours===1?'час':hours<5?'часа':'часов'):'Скидка 50%';
   let width=240, shapes=`<path d="${discountPath}"/>`;
   if(hours){
     width=0;
     shapes=Array.from(label.toUpperCase(),letter=>{
       if(letter===' '){width+=14;return ''}
       const [advance,d]=glyphs[letter];
       const x=width;
       width+=advance+6;
       return `<path transform="translate(${x})" d="${d}"/>`;
     }).join('');
     width-=6;
   }
   svg.setAttribute('viewBox','-2 -2 260 80');
   svg.setAttribute('role','img');
   svg.setAttribute('aria-label',label+' · прогресс '+Math.floor(ratio*100)+'%');
   const transform=`translate(16 0) skewX(-11.89) scale(${240/width} 1)`;
   svg.innerHTML=`<defs><clipPath id="fill-${i}"><rect width="${256*ratio}" height="76"/></clipPath></defs>
     <g clip-path="url(#fill-${i})" fill="currentColor" fill-rule="evenodd">
       <g transform="${transform}">${shapes}</g>
     </g>
     <g transform="${transform}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2">${shapes}</g>`;
   return svg;
 }
 function offers(services,wallet){
   const rate=Number(wallet?.rate)>0?Number(wallet.rate):1;
   function tiers(names,defaults){
     const service=services.find(s=>s.active&&!s.legacyOnly&&s.publicVisible&&!s.isRentalPackage&&
       [s.publicName,s.name].some(n=>names.includes(n?.trim().toLowerCase())));
     return defaults.map((fallback,index)=>{
       const tier=service?.priceTiers?.find(t=>(!t.period||t.period==='regular')&&Number(t.durationHours??t.hours)===index+1);
       return Math.ceil((tier?.totalPrice>0?tier.totalPrice:fallback)/rate);
     });
   }
   const items=[
     ['Часы записи',tiers(['запись','запись вокала'],[1200,2400,3300,4250,5200,6150])],
     ['Аренда',tiers(['аренда','аренда студии'],[1000,1900,2800,3600,4400,5100])],
     ['Часы работы',tiers(['час работы','часы работы'],[1800,3600,4800,6000,7200,8400])],
     ['Скидка на сведение',[3000]]
   ];
   const amount=Math.max(0,Number(wallet?.balance)||0);
   const position=rail.scrollLeft;
   rail.replaceChildren(...items.map(([label,prices],i)=>{
     const card=document.createElement('article');
     const earned=prices.reduce((best,cost,index)=>amount>=cost?index+1:best,0);
     const complete=earned===prices.length;
     const target=complete?earned:earned+1;
     const price=prices[target-1];
     const base=earned?prices[earned-1]:0;
     const ratio=complete?1:(amount-base)/(price-base);
     card.classList.toggle('ready',Boolean(wallet?.enabled&&earned));
     const status=!wallet?'':!wallet.enabled?'Списание приостановлено':complete?'Бонусов хватает ✓':
       earned?'Есть '+earned+' ч · ещё '+fmt(price-amount):'Не хватает '+fmt(price-amount);
     card.append(node('h3',label),lettering(i,ratio,prices.length>1?target:0),node('b',fmt(price)+' бонусов'));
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
