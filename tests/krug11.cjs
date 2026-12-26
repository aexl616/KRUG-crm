const assert=require('node:assert/strict'),f=require('../krug11.js');
const order={amount:5000,method:'Перевод',guide:'aura',lead:'aura',performer:'ae',hours:2,category:'organic'};
for(const [service,fee] of [['Запись',600],['Час работы',1200],['Аренда',0],['Мастеринг',2160]]){
 const x=f.calculate({...order,service});
 assert.equal(x.fee,fee*100);assert.equal(x.guide,24000);assert.equal(x.credits.aura,x.shares.aura+48000+x.operations);
}
for(const method of ['Наличные','Перевод','Юрлицо','По записи'])for(const lead of ['ae','','x'])for(const saleStatus of ['active','done']){
 const x=f.calculate({...order,amount:2400.17,tip:551,method,lead,saleKind:'remote',saleStatus});
 assert.equal(x.gross,Object.values(x.credits).reduce((a,b)=>a+b)+x.reserve+x.external+x.held);
 assert.equal(x.reserve,saleStatus==='active'?x.fee+x.operations:0);
 if(method==='Наличные'){assert.equal(x.held,0);assert.equal(x.tax,0)}
}
assert.equal(f.discounted(2400,'ref'),2280);assert.equal(f.discounted(2400,'signed'),2160);
const example=f.calculate({...order,amount:10000,service:'Запись',lead:'out',guide:'buga'});
assert.deepEqual(example.credits,{ae:132360,aura:152760,buga:120360,ysog:72360,common:482160});
const pending=f.calculate({...order,lead:'out',guide:'out',performer:'out',saleKind:'remote',saleStatus:'active'});
assert.equal(pending.reserve,237600);
assert.equal(pending.credits.common,164640);
