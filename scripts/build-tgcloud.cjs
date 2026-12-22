'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const src=path.join(root,'apps','miniapp'),dest=path.join(root,'dist-tgcloud');
const preview=process.argv.includes('--preview');
fs.rmSync(dest,{recursive:true,force:true});fs.mkdirSync(dest,{recursive:true});
for(const f of fs.readdirSync(src,{withFileTypes:true})){
  if(f.isFile()&&/\.(html|js|css|png|jpe?g|webp|svg|woff2?|ttf|ico)$/i.test(f.name))fs.copyFileSync(path.join(src,f.name),path.join(dest,f.name));
}
for(const f of ['index.html','wallet.js','wallet.css','krug-wordmark.png','config.js','telegram.js','mode.js']){
 if(!fs.existsSync(path.join(dest,f)))throw Error('Missing asset: '+f);
}
if(!preview){
 const file=path.join(dest,'wallet.js');fs.writeFileSync(file,fs.readFileSync(file,'utf8').replaceAll('krug_studio_bot','stereokrug_bot'));
}
if(preview){
 const file=path.join(dest,'wallet.js');
 const marker=' async function api(path,body){';
 let js=fs.readFileSync(file,'utf8');
 if(!js.includes(marker))throw Error('Wallet API changed');
 js=js.replace(marker,marker+`
   if(path==='bookings/sync')return new Promise((resolve,reject)=>{
     const cloud=window.Telegram?.WebApp?.Serverless;
     if(!cloud)return reject(Error('SERVERLESS_UNAVAILABLE'));
     cloud.call('previewWallet',{},(error,result)=>error?reject(error):resolve(result));
   });
 `);
 fs.writeFileSync(file,js);
 const index=path.join(dest,'index.html');
 fs.writeFileSync(index,fs.readFileSync(index,'utf8').replace('<body>','<body><div style="text-align:center;font-size:12px;color:#ff7946">ТЕСТОВЫЙ РЕЖИМ</div>').replace('wallet.js?v=147','wallet.js?v=preview'));
}
console.log(preview?'Preview build: fictional wallet, public catalog only':'Production build: existing signed CRM wallet API');
