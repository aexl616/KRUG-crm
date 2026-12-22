function renderMonthFlow(stats,source=state) {
  const flow=KrugFinance.monthFlow(source,stats.period,stats.asOf);
  if(!flow)return '';
  const {days,total,count,previous,delta}=flow;
  const month=new Date(stats.period.start+'T12:00:00');
  const title=month.toLocaleDateString('ru-RU',{month:'long',year:'numeric'}).replace(' г.','');
  const prior=new Date(month.getFullYear(),month.getMonth()-1,1);
  const priorLabel=prior.toLocaleDateString('ru-RU',{month:'short'});
  const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
  const last=days.at(-1);
  const values=days.flatMap(d=>[d.received,d.spent]);
  const low=Math.min(0,...values),high=Math.max(0,...values);
  const scale=10**Math.floor(Math.log10(Math.max(1,high-low)));
  const step=high===low?1:Math.ceil((high-low)/scale*2.5)*scale/10;
  const min=Math.floor(low/step)*step,max=Math.max(min+step,Math.ceil(high/step)*step);
  const x=i=>i/total*100,y=v=>100-(v-min)/(max-min)*100;
  const grid=high===low?"":Array.from({length:Math.round((max-min)/step)+1},(_,i)=>{
    const value=min+step*i;
    const label=value.toLocaleString('ru-RU',{notation:'compact',maximumFractionDigits:2});
    return '<span class="mf-grid" style="top:'+y(value)+'%"><i>'+label+'</i></span>';
  }).join('');
  const ticks=[1,5,10,15,20,25,total].map(i=>'<small style="left:'+x(i)+'%">'+i+'</small>').join('');
  const paths=['received','spent'].map(field=>{
    const d='M0 '+y(0)+days.map(row=>' H'+x(row.day-.5)+' V'+y(row[field])+' H'+x(row.day)).join('');
    return '<path class="mf-'+field+'" d="'+d+'"/>';
  }).join('');
  const span=count===1?'1':'1–'+count;
  const comparison=previous.some(r=>r.income||r.expense||r.payout)
    ? '<div class="mf-delta">Итог за '+span+' '+month.toLocaleDateString('ru-RU',{month:'short'})+' по сравнению с '+span+' '+priorLabel+' <b class="'+(delta<0?'negative':'')+'">'+(delta>0?'+':'')+fmt(delta)+'</b></div>':'';
  const details=days.map(d=>{
    const date=new Date(month.getFullYear(),month.getMonth(),d.day).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
    return '<div class="mf-day" data-day="'+d.day+'" style="--pos:'+x(d.day)+'%;--in:'+y(d.received)+'%;--out:'+y(d.spent)+'%" '+(d===last?'':'hidden')+'><span class="mf-marker"></span><strong>'+date+'</strong><span>Оплаты <b>'+fmt(d.income)+'</b></span><span>Расходы <b>'+fmt(d.expense)+'</b></span><span>Выплаты <b>'+fmt(d.payout)+'</b></span><span>Итог дня <b>'+fmt(KrugFinance.amount(d.income-d.expense-d.payout))+'</b></span></div>';
  }).join('');
  return `<section class="mf" aria-label="Движение денег за месяц">
    <header><div><h2>${title}</h2><div class="mf-net">Итог с начала месяца <strong>${fmt(last.net)}</strong></div></div>
    <div class="mf-nav"><button type="button" data-month-shift="-1" aria-label="Предыдущий месяц">←</button><button type="button" data-month-shift="1" aria-label="Следующий месяц" ${stats.period.start>=KrugFinance.periodRange('month').start?'disabled':''}>→</button></div></header>
    ${comparison}
    <div class="mf-key"><span>Поступило</span><span>Потрачено с выплатами</span></div>
    <div class="mf-body"><div class="mf-chart">${grid}${ticks}
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>
    ${!values.some(Boolean)?'<div class="mf-empty">За этот период операций нет</div>':''}
    <input style="left:${100/total}%;width:${x(days.length-1)}%" type="range" min="1" max="${days.length}" value="${days.length}" aria-label="День месяца" aria-valuetext="${last.day}"></div>
    <div class="mf-info" aria-live="polite">${details}</div></div>
  </section>`;
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-month-shift]');
  if(!button||!canViewFinance())return;
  const date=new Date(KrugFinance.periodRange(financePeriod).start+'T12:00:00');
  date.setMonth(date.getMonth()+Number(button.dataset.monthShift));
  const range=KrugFinance.periodRange('month',date);
  financePeriod=range.start===KrugFinance.periodRange().start?'month':
    range.start===KrugFinance.periodRange('lastMonth').start?'lastMonth':range;
  render();
});
function showFlowDay(input,day){
  const root=input.closest('.mf');
  input.value=day;
  const old=root.querySelector('.mf-day:not([hidden])');
  const next=root.querySelector('[data-day="'+input.value+'"]');
  if(old===next)return;
  old.hidden=true;
  next.hidden=false;
  input.setAttribute('aria-valuetext',next.textContent);
}
document.addEventListener('input',e=>{
  if(e.target.matches('.mf input'))showFlowDay(e.target,e.target.value);
});
document.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||!e.target.matches('.mf input'))return;
  const box=e.target.getBoundingClientRect();
  showFlowDay(e.target,Math.round((e.clientX-box.left)/box.width*(e.target.max-1))+1);
});
