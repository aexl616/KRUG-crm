/* Pure Finance 2.0 calculations. No DOM, storage, network or role side effects. */
(function(root) {
  const Settings=typeof module!=='undefined'&&module.exports?require('./settings-core.js'):root.KrugSettings;
  const earning=(data,b)=>Settings.calculateEmployeeEarning(b,(data.users||[]).find(u=>u.id===employeeId(data,b))||{},data.settings?.payouts||Settings.payoutDefaults);
  const categories = ['Аренда','Коммунальные','Интернет/связь','Оборудование','Ремонт','Расходники','Реклама','Подписки/софт','Подрядчики','Транспорт','Налоги','Прочее'];
  const periods = {today:'Сегодня',week:'Неделя',month:'Расчётный месяц · 11–10',lastMonth:'Прошлый месяц',all:'Всё время'};
  const cents = n => Number.isFinite(Number(n)) ? Math.round(Number(n) * 100) : 0;
  const amount = n => cents(n) / 100;
  const sum = (rows, pick = x => x.amount) => rows.reduce((total,row) => total + cents(pick(row)),0) / 100;
  // Keep the full order and allocation snapshot even after cancellation. Cash is zero exactly once.
  function remoteSaleFinance(order, previous, distribution) {
    const total=amount(order.orderAmount ?? order.amount);
    const cancelled=order.saleStatus==='cancelled';
    const prior=previous?.saleDistributionSnapshot||previous?.distributionSnapshot;
    let full=prior&&Number(prior.amount)===total?prior:Settings.distributionSnapshot(total,prior?.categoryId||'online',distribution);
    const rule=Settings.studioRule(order);
    if(rule&&!full.allocations.some(a=>a.walletId==='studio-pay-u1'))full=Settings.studioAllocation(full,amount(total*rule.payoutPercent/100));
    else if(!rule&&full.allocations.some(a=>a.walletId==='studio-pay-u1'))full=Settings.distributionSnapshot(total,'online',distribution);
    const zero={...full,amount:0,allocations:(full.allocations||[]).map(a=>({...a,amount:0}))};
    return {...order,earningSnapshot:rule,orderAmount:total,amount:cancelled?0:total,salePaid:!cancelled,saleDistributionSnapshot:full,distributionSnapshot:cancelled?zero:full};
  }
  function classifyClient(client,bookings,today){
    const keys=new Set([client.id,client.miniAppClientId?'miniapp-client-'+client.miniAppClientId:null].filter(Boolean));
    const visits=(bookings||[]).filter(b=>b.status==='завершено'&&keys.has(b.clientId)&&validDate(b.date)&&b.date<=today);
    const age=d=>Math.round((Date.parse(today+'T00:00:00Z')-Date.parse(d+'T00:00:00Z'))/86400000);
    const recent=visits.filter(b=>age(b.date)<90),days90=new Set(recent.map(b=>b.date)).size,days60=new Set(recent.filter(b=>age(b.date)<60).map(b=>b.date)).size;
    const avg=recent.length?sum(recent)/recent.length:0,last=visits.map(b=>b.date).sort().at(-1),inactive=last?age(last):null;
    let status='Новый';
    if(inactive!==null){
      if(inactive>=180)status='Архив';else if(inactive>=60)status='Спящий';
      else if(visits.length>=5&&days60>=3&&avg>=3000)status='VIP';
      else if(days90>=3)status='Постоянный';else if(visits.length>=2)status='Активный';
    }
    return {status,completed:visits.length,days90,days60,averageCheck:amount(avg),daysSinceLast:inactive,lastVisit:last||''};
  }
  function tipSplit(total,pct){
    const cents=Math.round(Number(total)*100), employee=Math.round(cents*Number(pct)/100);
    return {employee:employee/100,studio:(cents-employee)/100};
  }
  function tipAllocation(b,studio,distribution){
    const category=b.serviceCategoryId||'extra';
    if(!studio)return {version:1,categoryId:category,amount:0,allocations:[]};
    // The employee share has already been reserved outside the studio wallets.
    return Settings.studioAllocation(Settings.distributionSnapshot(studio,category,distribution),0);
  }
  function bookingTipPayment(b,previous,distribution){
    const t=b.bookingTip,total=amount(t.amount),pct=Number(t.employeePercent),{employee,studio}=tipSplit(total,pct);
    return {...previous,id:previous?.id||'booking-tip-'+b.id,tipBookingId:b.id,bookingId:'',date:b.date,clientId:b.clientId||'',client:b.client||b.clientName||'',service:'Чаевые',amount:total,method:'По записи',employeeId:b.employeeId||'',employee:b.employee||b.employeeName||'',saleKind:'tip',saleStatus:'done',salePaid:true,tipPercent:pct,tipEmployee:employee,tipStudio:studio,distributionSnapshot:t.distributionSnapshot||tipAllocation(b,studio,distribution)};
  }
  const key = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const dateValue = d => String(d || '').slice(0,10);
  function validDate(d) { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false; const value = new Date(d+'T12:00:00'); return Number.isFinite(+value) && key(value) === d; }
  const studioNow=()=>new Date(Settings.zonedDate(new Date(),'Europe/Moscow')+'T12:00:00');
  function periodRange(period = 'month', now = studioNow()) {
    const today = key(now), y = now.getFullYear(), m = now.getMonth();
    if (period && typeof period === 'object') {
      if (!validDate(period.start) || !validDate(period.end) || period.start > period.end) throw new Error('Некорректный период');
      return {start:period.start,end:period.end,label:'Выбранный период'};
    }
    if (period === 'all') return {start:'0001-01-01',end:today,label:periods.all};
    if (period === 'today') return {start:today,end:today,label:periods.today};
    if (period === 'week') { const d = new Date(y,m,now.getDate(),12); d.setDate(d.getDate()-(d.getDay()+6)%7); const start=key(d); d.setDate(d.getDate()+6); return {start,end:key(d),label:periods.week}; }
    const previous = period === 'lastMonth', first=m-(now.getDate()<11?1:0)-(previous?1:0);
    return {start:key(new Date(y,first,11)),end:key(new Date(y,first+1,10)),label:previous?periods.lastMonth:periods.month};
  }
  function migrate(data, now = new Date()) {
    return {...data, expenses:(Array.isArray(data.expenses)?data.expenses:[]).map(e => ({...e,id:e.id || crypto.randomUUID(),date:e.date || key(now),category:categories.includes(e.category)?e.category:'Прочее',title:e.title || 'Расход',amount:amount(e.amount),employeeId:e.employeeId || '',comment:e.comment || '',recurring:e.recurring === true || e.recurring === 'monthly',createdAt:e.createdAt || now.toISOString(),updatedAt:e.updatedAt || e.createdAt || now.toISOString()})),financePlan:{...data.financePlan,monthlyRevenueTarget:Math.max(0,amount(data.financePlan?.monthlyRevenueTarget)),monthlyExpenseLimit:Math.max(0,amount(data.financePlan?.monthlyExpenseLimit))}};
  }
  const paid = p => !p.status || p.status === 'Выплачено';
  const payoutDate = p => dateValue(p.paidAt || p.createdAt);
  const expenseSignature = e => JSON.stringify([e.category || 'Прочее',String(e.title || '').trim().toLowerCase(),e.employeeId || '']);
  function employeeId(data,b) { return b.employeeId || (data.users || []).find(u=>u.name === (b.employeeName || b.employee))?.id || ''; }
  function earningBookings(data) {
    const bookings=data.bookings||[];
    const remote=(data.payments||[]).filter(p=>p.saleKind==='remote'&&p.saleStatus==='done'&&p.salePaid!==false)
      .flatMap(p=>{
        if(p.legacyBooking)return bookings.some(b=>b.id===p.legacyBooking.id)?[]:[{...p.legacyBooking,status:'завершено'}];
        if(!Settings.studioRule(p))return [];
        return [{...p,id:'sale-'+p.id,date:p.deliveredOn||p.date,status:'завершено'}];
      });
    return [...bookings,...remote];
  }
  function employeeRows(data, end, includeFuturePlans = false) {
    const bookings = earningBookings(data).filter(b=>b.date<=end && earning(data,b)>0);
    const payouts = (data.payouts || []).filter(p=>p.status!=='Отменено');
    const resolvePayout = p => p.employeeId || (data.users || []).find(u=>u.name===(p.employeeName || p.recipient))?.id || '';
    const ids = new Set([...(data.users || []).map(u=>u.id),...bookings.map(b=>employeeId(data,b)),...payouts.map(resolvePayout)]);
    return [...ids].map(id=>{
      const employee=(data.users || []).find(u=>u.id===id) || null;
      const completed=bookings.filter(b=>employeeId(data,b)===id);
      const payments=payouts.filter(p=>resolvePayout(p)===id && paid(p) && payoutDate(p)<=end && validDate(payoutDate(p)));
      const planned=payouts.filter(p=>resolvePayout(p)===id && p.status==='Запланировано' && (includeFuturePlans || payoutDate(p)<=end));
      // Accruals use the employee's terms, including fixed fees for free sessions.
      const earned=sum(completed,b=>earning(data,b))+sum((data.payments||[]).filter(p=>p.saleKind==='tip'&&p.employeeId===id&&validDate(p.date)&&p.date<=end),p=>p.tipEmployee), paidTotal=sum(payments,p=>Math.max(0,amount(p.amount))), plannedTotal=sum(planned,p=>Math.max(0,amount(p.amount)));
      const outstanding=Math.max(0,amount(earned-paidTotal));
      const last=[...payments].sort((a,b)=>String(b.paidAt || b.createdAt).localeCompare(String(a.paidAt || a.createdAt)))[0];
      return {id,employee,name:employee?.name || (id?'Удалённый сотрудник':'Без сотрудника'),earned,paid:paidTotal,planned:plannedTotal,outstanding,available:Math.max(0,amount(outstanding-plannedTotal)),reserve:Math.max(outstanding,plannedTotal),overpaid:Math.max(0,amount(paidTotal+plannedTotal-earned)),lastPayout:last || null,completedBookings:completed};
    });
  }
  function stats(data, period='month', now=studioNow()) {
    const range=periodRange(period,now),today=key(now),end=range.end<today?range.end:today;
    const inside=d=>validDate(dateValue(d)) && dateValue(d)>=range.start && dateValue(d)<=end;
    const until=d=>validDate(dateValue(d)) && dateValue(d)<=end;
    const bookings=data.bookings || [],payments=data.payments || [],expenses=data.expenses || [],payouts=data.payouts || [];
    const completed=bookings.filter(b=>b.status==='завершено' && inside(b.date));
    const actualPayments=payments.filter(p=>inside(p.date));
    const actualExpenses=expenses.filter(e=>inside(e.date));
    const actualPayouts=payouts.filter(p=>paid(p) && inside(payoutDate(p)));
    // Resolve direct, legacy and certificate links once per calculation.
    const byBooking=new Map(), byPayment=new Map();
    const index=(map,key,row)=>{
      if(!key)return;
      if(!map.has(key))map.set(key,[]);
      map.get(key).push(row);
    };
    for(const b of bookings){
      index(byBooking,b.id,b);
      index(byPayment,b.paymentId,b);
    }
    const links=new Map(), matched=new Set();
    for(const p of payments){
      const targets=new Set([...(p.bookingId?byBooking.get(p.bookingId):byPayment.get(p.id))||[],
        ...byBooking.get(p.redeemedBookingId)||[]]);
      for(const b of targets){
        if(p.bookingId===b.id||(!p.bookingId&&p.id===b.paymentId))matched.add(p);
        index(links,b,p.saleKind==='certificate'&&p.redeemedBookingId===b.id?{...p,amount:Math.min(b.amount,p.amount)}:p);
      }
    }
    const linked=b=>links.get(b)||[];
    const received = b => sum(linked(b).filter(p=>until(p.date)));
    const unpaid = b => Math.max(0,amount(amount(b.amount)-received(b)));
    const employees=employeeRows(data,end,end===today);
    const remoteReserve=limit=>sum(payments.filter(p=>p.saleKind==='remote'&&p.salePaid!==false&&p.employeeId==='u1'&&p.date<=limit&&(p.saleStatus==='active'||(p.saleStatus==='done'&&p.deliveredOn>limit))),p=>amount(p.amount*(p.earningSnapshot?.payoutPercent??40)/100));
    const saleRevenue=p=>p.salePaid===false||p.saleStatus==='cancelled'?0:p.saleKind==='tip'?Number(p.tipStudio||0):p.saleKind==='remote'?Number(p.amount||0):0;
    const revenue=sum(completed)+sum(actualPayments,saleRevenue),cashIn=sum(actualPayments),expenseTotal=sum(actualExpenses),payoutsPaid=sum(actualPayouts);
    const netCash=amount(cashIn-expenseTotal-payoutsPaid);
    const cashBalanceAsOf=amount(sum(payments.filter(p=>until(p.date)))-sum(expenses.filter(e=>until(e.date)))-sum(payouts.filter(p=>paid(p)&&until(payoutDate(p)))));
    const employeeOutstanding=sum(employees,e=>e.outstanding),obligationsReserve=amount(sum(employees,e=>e.reserve)+remoteReserve(end));
    const freeCashAfterObligations=amount(cashBalanceAsOf-obligationsReserve);
    const rank = (rows,label) => { const groups=new Map();rows.forEach(row=>{const name=label(row);groups.set(name,(groups.get(name)||0)+cents(row.amount));});return [...groups].map(([name,value])=>({name,amount:value/100})).sort((a,b)=>b.amount-a.amount); };
    const month=periodRange('month',now),monthInside=d=>validDate(dateValue(d)) && dateValue(d)>=month.start && dateValue(d)<=month.end;
    const monthCompleted=bookings.filter(b=>b.status==='завершено' && monthInside(b.date) && b.date<=today);
    const future=bookings.filter(b=>b.status==='подтверждено' && monthInside(b.date) && new Date(`${b.date}T${b.time || '00:00'}`).getTime()>now.getTime());
    const monthExpenses=expenses.filter(e=>monthInside(e.date));
    const recurringGroups=new Map();
    expenses.filter(e=>validDate(e.date) && e.date<=month.end).forEach(e=>{const k=expenseSignature(e),old=recurringGroups.get(k);if(!old || e.date>old.date || (e.date===old.date && String(e.updatedAt)>String(old.updatedAt)))recurringGroups.set(k,e);});
    const projectedExpenses=[...recurringGroups.values()].filter(e=>e.recurring && !monthExpenses.some(p=>expenseSignature(p)===expenseSignature(e)));
    const forecastExpenses=sum([...monthExpenses,...projectedExpenses]);
    const currentEmployees=employeeRows({...data,payouts:payouts.filter(p=>p.status!=='Запланировано' || payoutDate(p)<=month.end)},today,true);
    const monthPaid=sum(payouts.filter(p=>paid(p) && monthInside(payoutDate(p)) && payoutDate(p)<=today));
    const futureEarnedById=new Map();future.forEach(b=>{const id=employeeId(data,b);futureEarnedById.set(id,(futureEarnedById.get(id)||0)+cents(earning(data,{...b,status:'завершено'})));});
    const forecastReserve=sum(currentEmployees,e=>Math.max(amount(e.outstanding+(futureEarnedById.get(e.id)||0)/100),e.planned));
    const missingFutureReserve=[...futureEarnedById].filter(([id])=>!currentEmployees.some(e=>e.id===id)).reduce((n,[,value])=>n+value,0)/100;
    const forecastPayouts=amount(monthPaid+forecastReserve+missingFutureReserve+remoteReserve(today));
    const forecastRevenue=amount(sum(monthCompleted)+sum(future)+sum(payments.filter(p=>monthInside(p.date)&&p.date<=today),saleRevenue));
    const currentUnpaid=bookings.filter(b=>b.status==='завершено' && b.date<=today).reduce((total,b)=>total+Math.max(0,cents(b.amount)-cents(sum(linked(b).filter(p=>dateValue(p.date)<=today)))),0)/100;
    const futureCash=sum(future,b=>Math.max(0,amount(amount(b.amount)-sum(linked(b).filter(p=>dateValue(p.date)<=today)))));
    const openingCash=amount(sum(payments.filter(p=>validDate(p.date)&&p.date<month.start))-sum(expenses.filter(e=>validDate(e.date)&&e.date<month.start))-sum(payouts.filter(p=>paid(p)&&validDate(payoutDate(p))&&payoutDate(p)<month.start)));
    const forecastFreeCash=amount(openingCash+sum(payments.filter(p=>monthInside(p.date)&&p.date<=today))+currentUnpaid+futureCash-forecastExpenses-forecastPayouts);
    const target=Math.max(0,amount(data.financePlan?.monthlyRevenueTarget)),limit=Math.max(0,amount(data.financePlan?.monthlyExpenseLimit));
    const monthActualRevenue=sum(monthCompleted)+sum(payments.filter(p=>monthInside(p.date)&&p.date<=today),saleRevenue),monthActualExpenses=sum(monthExpenses.filter(e=>e.date<=today));
    const warnings=[];
    const add=(code,severity,title,entityType='',entityId='',value=null,description='')=>warnings.push({code,severity,level:severity,type:title,title,entityType,targetId:entityId,action:['booking','payment','payout'].includes(entityType)?entityType:'',amount:value,description,employeeId:entityType==='employee'?entityId:'',date:''});
    completed.forEach(b=>{
      const receivedAmount=received(b),due=unpaid(b);
      if (!employeeId(data,b)) add('booking_without_employee','critical','Запись без сотрудника','booking',b.id,null,b.client || b.clientName || '');
      if (!linked(b).filter(p=>until(p.date)).length) add('unpaid_booking','critical','Завершённая запись без оплаты','booking',b.id,amount(b.amount),b.client || '');
      else if(due>0) add('underpayment','warning','Недоплата по записи','booking',b.id,due,b.client || '');
      if(receivedAmount>amount(b.amount)) add('overpayment','warning','Переплата по записи','booking',b.id,amount(receivedAmount-amount(b.amount)),b.client || '');
    });
    bookings.filter(b=>inside(b.date)&&b.status!=='завершено'&&b.status!=='отменено'&&!employeeId(data,b)).forEach(b=>add('booking_without_employee','warning','Запись без сотрудника','booking',b.id,null,b.client || ''));
    actualPayments.forEach(p=>{if(!p.saleKind&&!matched.has(p))add('unlinked_payment','info','Платёж без записи','payment',p.id,amount(p.amount),p.client || '');});
    employees.filter(e=>e.overpaid>0).forEach(e=>add('payout_over_earned','critical','Выплаты превышают начисления','employee',e.id,e.overpaid,e.name));
    actualExpenses.forEach(e=>{if(cents(e.amount)<=0)add('invalid_expense','critical','Расход должен быть больше нуля','expense',e.id,amount(e.amount),e.title);});
    const recurring=new Map();actualExpenses.filter(e=>e.recurring).forEach(e=>{const id=expenseSignature(e)+e.date.slice(0,7);if(recurring.has(id))add('duplicate_recurring','warning','Повтор ежемесячного расхода','expense',e.id,amount(e.amount),e.title);else recurring.set(id,e);});
    const plannedPayouts=sum(employees,e=>e.planned);
    if(plannedPayouts>Math.max(0,cashBalanceAsOf))add('planned_over_cash','critical','План выплат превышает остаток','', '',amount(plannedPayouts-cashBalanceAsOf));
    if(freeCashAfterObligations<0)add('negative_free_cash','critical','Отрицательный свободный остаток','','',freeCashAfterObligations);
    if(limit>0 && monthActualExpenses>limit)add('expense_limit','critical','Превышен лимит расходов месяца','','',amount(monthActualExpenses-limit),month.start.slice(0,7));
    const health=warnings.some(w=>w.severity==='critical') || freeCashAfterObligations<0 ? 'Риск' : (limit>0&&monthActualExpenses>limit*.8)||employeeOutstanding>Math.max(0,cashBalanceAsOf)||warnings.some(w=>w.severity==='warning') ? 'Внимание':'Хорошо';
    const serviceRevenue=rank(completed,b=>b.serviceName || b.service || 'Без услуги'),clientRevenue=rank(completed,b=>b.clientName || b.client || 'Без клиента');
    return {period:range,asOf:end,revenue,cashIn,studioTips:sum(actualPayments.filter(p=>p.saleKind==='tip'),saleRevenue),unpaidRevenue:sum(completed,unpaid),receivedForCompleted:sum(completed,b=>Math.min(amount(b.amount),received(b))),expenses:expenseTotal,payoutsPaid,employeeEarned:sum(earningBookings(data).filter(b=>inside(b.date)),b=>earning(data,b))+sum(actualPayments.filter(p=>p.saleKind==='tip'),p=>p.tipEmployee),employeeOutstanding,plannedPayouts,netCash,openingCash:amount(cashBalanceAsOf-netCash),cashBalanceAsOf,obligationsReserve,freeCashAfterObligations,averageCheck:completed.length?amount(sum(completed)/completed.length):0,completedBookings:completed.length,employees,forecastRevenue,forecastExpenses,forecastPayouts,forecastFreeCash,forecastMonth:month,forecastReceivables:currentUnpaid,forecastFutureCash:futureCash,projectedExpenses,plan:{revenueTarget:target,revenueActual:monthActualRevenue,revenuePercent:target?Math.round(monthActualRevenue/target*100):null,revenueRemaining:Math.max(0,amount(target-monthActualRevenue)),expenseLimit:limit,expenseActual:monthActualExpenses,expenseRemaining:limit?amount(limit-monthActualExpenses):null},expenseCategories:rank(actualExpenses,e=>e.category || 'Прочее'),largestExpense:[...actualExpenses].sort((a,b)=>b.amount-a.amount)[0] || null,serviceRevenue,employeeRevenue:rank(completed,b=>(data.users || []).find(u=>u.id===employeeId(data,b))?.name || 'Без сотрудника'),topService:serviceRevenue[0] || null,topClient:clientRevenue[0] || null,warnings,health};
  }
  // The same date fields and paid-status rules as the cash KPIs.
  function monthFlow(data,range,asOf) {
    const start=new Date(range.start+'T12:00:00');
    if(range.start.slice(-2)!=='11'||range.end!==periodRange('month',start).end||asOf<range.start)return null;
    const length=(from,to)=>1+Math.round((Date.parse(to)-Date.parse(from))/86400000);
    const prev=periodRange('lastMonth',start);
    const build=(period,limit)=>{
      const days=Array.from({length:limit},(_,i)=>({day:i+1,income:0,expense:0,payout:0}));
      const add=(rows,field,date)=>{
        for(const row of rows||[]){
          const d=dateValue(date(row));
          if(d<period.start||d>period.end||!validDate(d))continue;
          const item=days[length(period.start,d)-1];
          if(item)item[field]=amount(item[field]+amount(row.amount));
        }
      };
      add(data.payments,'income',x=>x.date);
      add(data.expenses,'expense',x=>x.date);
      add((data.payouts||[]).filter(paid),'payout',payoutDate);
      let received=0,spent=0;
      for(const row of days){
        row.received=received=amount(received+row.income);
        row.spent=spent=amount(spent+row.expense+row.payout);
        row.net=amount(received-spent);
      }
      return days;
    };
    const total=length(range.start,range.end);
    const days=build(range,Math.min(total,length(range.start,asOf)));
    const count=Math.min(days.length,length(prev.start,prev.end));
    const previous=build(prev,count);
    return {days,total,count,previous,delta:amount(days[count-1].net-previous[count-1].net)};
  }
  const api={tipSplit,tipAllocation,classifyClient,bookingTipPayment,remoteSaleFinance,monthFlow,categories,periods,periodRange,validDate,migrate,stats,employeeRows,amount,key,sum};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.KrugFinance=api;
})(globalThis);
