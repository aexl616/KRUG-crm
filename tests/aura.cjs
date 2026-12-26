const assert=require('node:assert/strict'),f=require('../krug11');
const uid='56520b97-4643-4bc2-bf6b-da1feb58dd9f';
assert.equal(f.wallets.aura,'AURA');
assert.equal(f.partner(uid,'renamed'),'aura');
for(const alias of [uid,'AURA13','AURA 13','AURA','aura']){
 const o=f.calculate({amount:1000,method:'Перевод',service:'Запись',hours:1,lead:alias,guide:alias,performer:alias});
 assert.equal(o.credits.aura,o.shares.aura+9600+30000+o.operations);
 assert.equal(o.external,0);
}
