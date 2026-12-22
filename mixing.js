const mixingOptions = [
  ['mixVocal','Коррекция вокала'],
  ['mixLong','Более 4 минут'],
  ['mixStems','Мультитрек бита']
];
const podcastOptions=[
  ['podTracks','Более 10 дорожек'],
  ['podLength','Более 40 минут'],
  ['podEdits','Более 3 правок']
];
const isPodcastMix=item=>(item?.podcastType||item?.id)==='svc-podcast-mix';
const isMixService=item=>item?.id==='svc-mixing'||isPodcastMix(item);
function mixingQuote(data, service, previous) {
  const people=isPodcastMix(service)?0:Number(data.mixPeople || 0);
  if(!Number.isSafeInteger(people)||people<0||!Number.isSafeInteger((people+3)*500))
    throw new Error('Укажи целое число дополнительных участников от нуля.');
  const saved=previous?.mixing;
  const same=previous && (previous.serviceId ? previous.serviceId===service.id : previous.service===service.name);
  const base=Number((same ? saved?.base ?? previous.amount : null) ?? service.price);
  const flags=Object.fromEntries((isPodcastMix(service)?podcastOptions:mixingOptions).map(([key])=>[key,data[key]==='on']));
  const extra=500*(people+Object.values(flags).filter(Boolean).length);
  return {amount:base+extra,mixing:{...flags,people,base,extra}};
}

function setupMixing(form) {
  const payment=form.getAttribute('id')==='paymentForm';
  const select=form.elements[payment?'service':'serviceId'];
  if(!select)return;
  const previous=(payment?state.payments:state.bookings).find(row=>row.id===form.elements.id?.value);
  const field=form.elements.amount;
  const service=()=>serviceById(payment?select.selectedOptions[0]?.dataset.serviceId:select.value);
  function mount(){
    form.querySelector('.mix-options')?.remove();
    const item=service();
    if(!isMixService(item))return;
    const saved=previous?.serviceId===item.id?previous.mixing:null;
    const panel=document.createElement('fieldset');
    panel.className='mix-options full';
    panel.innerHTML='<legend>Дополнительно к сведению</legend>'+
      (isPodcastMix(item)?podcastOptions:mixingOptions).map(([key,label])=>`<label><input type="checkbox" name="${key}" ${saved?.[key]?'checked':''}><span>${label}</span><b>+500 ₽</b></label>`).join('')+
      '<label class="mix-people"><span>Доп. человек<small>Первый включён · +500 ₽ за каждого следующего</small></span><input type="number" inputmode="numeric" name="mixPeople" min="0" step="1" value="0" aria-label="Дополнительные участники"></label><output aria-live="polite"></output>';
    field.closest('.field').after(panel);
    if(isPodcastMix(item))panel.querySelector('.mix-people').remove();
    else panel.querySelector('[name=mixPeople]').value=saved?.people||0;
    field.min='0';
    field.readOnly=true;
    function update(){
      const out=panel.querySelector('output');
      try{
        const q=mixingQuote(Object.fromEntries(new FormData(form)),item,previous);
        field.value=q.amount;
        out.textContent=money(q.mixing.base)+' + '+money(q.mixing.extra)+' = '+money(q.amount);
        const hint=form.querySelector('[data-service-lock-hint],#priceHint');
        if(hint)hint.textContent='Базовая цена · '+money(q.mixing.base);
      }catch(error){out.textContent=error.message}
    }
    panel.addEventListener('input',update);
    panel.addEventListener('change',update);
    update();
  }
  select.addEventListener('change',mount);
  form.elements.categoryId?.addEventListener('change',mount);
  mount();
}
