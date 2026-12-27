'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const {normalizeManifest}=require('./manifest');
async function decrypt(file,key,signal){
 const size=fs.statSync(file).size;
 const header=Buffer.alloc(16),tag=Buffer.alloc(16);
 if(size<=32||!key||!/^[a-f0-9]{64}$/.test(key))throw Error('Access denied');
 const fd=fs.openSync(file,'r');
 try{fs.readSync(fd,header,0,16,0);fs.readSync(fd,tag,0,16,size-16)}finally{fs.closeSync(fd)}
 if(header.toString('ascii',0,4)!=='CTH1')throw Error('Format');
 const cipher=crypto.createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),header.subarray(4));
 cipher.setAAD(header);cipher.setAuthTag(tag);
 const tmp=file+'.partial';
 try{
   await pipeline(fs.createReadStream(file,{start:16,end:size-17}),cipher,fs.createWriteStream(tmp,{mode:0o600,flags:'wx'}),{signal});
   await fs.promises.rename(tmp,file);
 }finally{await fs.promises.rm(tmp,{force:true})}
}
function access(config,dir,safe,shell,network=fetch){
 const emailEnabled=config.emailEnabled===true;
 const url=config.accessUrl||'',bot=config.telegramBot||'';
 const ready=/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/hub$/.test(url);
 const sessionFile=path.join(dir,'access-session.bin');
 let token='',generation=0;
 const secure=()=>safe.isEncryptionAvailable()&&(process.platform!=='linux'||safe.getSelectedStorageBackend?.()!=='basic_text');
 try{
   if(ready&&secure()){
     const data=JSON.parse(safe.decryptString(fs.readFileSync(sessionFile)));
     if(data.url===url)token=data.token;
   }
 }catch{}
 function save(t){
   generation++;token=t;
   fs.rmSync(sessionFile,{force:true});
   if(t&&secure())fs.writeFileSync(sessionFile,safe.encryptString(JSON.stringify({url,token:t})),{mode:0o600});
 }
 async function call(op,data={}){
   if(!ready)throw Error('setup');
   const r=await network(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,op,token}),signal:AbortSignal.timeout(18000)});
   if(!r.ok)throw Error('offline');
   const v=await r.json();if(v.error)throw Error(v.error);
   return v;
 }
 async function command(op,data={}){
   try{
     if(op==='verify')return {ok:true,...await call('verify',{pid:data.pid})};
     if(op==='channel'){
       if(!/^[a-zA-Z0-9_]{5,32}$/.test(data.username))throw Error('invalid');
       await shell.openExternal('https://t.me/'+data.username);return {ok:true}
     }
     if(op==='bot'){
       if(!ready||!/^[a-zA-Z0-9_]{5,32}$/.test(bot))throw Error('setup');
       try {
         await shell.openExternal('tg://resolve?domain='+bot+'&start=hub');
       } catch {
         try { await shell.openExternal('https://t.me/'+bot+'?start=hub'); }
         catch { return {ok:false,reason:'botOpen'}; }
       }
       return {ok:true};
     }
     if(op==='status'&&!token)return {ok:true,ready,emailEnabled};
     if(op==='logout'){
       const pending=call('logout').catch(()=>{});save('');await pending;return {ok:true};
     }
     if(op==='status'){
       const {profile,providers}=await call('catalog');
       if(!profile)save('');
       return {ok:true,profile,providers,ready,emailEnabled};
     }
     if(!['email','login','link','redeem'].includes(op))throw Error('invalid');
     const {email,key,provider,code}=data;
     if(!emailEnabled&&(op==='email'||(['login','link'].includes(op)&&provider!=='telegram')))throw Error('invalid');
     if(op==='redeem'&&!token)throw Error('login');
     const r=await call(op,{email,key,provider,code,consent:data.consent===true});
     if(op==='login'){if(!r.token)throw Error('invalid');save(r.token)}
     return {ok:true,pid:r.pid,already:r.already};
   }catch(e){return {ok:false,reason:e.message}}
 }
 async function extend(manifest){
   if(!ready)return;
   const epoch=generation;
   const {items}=await call('catalog');
   if(epoch!==generation)return;
   for(const p of items){
     if(!['plugins','kits'].includes(p.kind)||manifest[p.kind].some(x=>x.id===p.id))continue;
     const platforms=p.assets;
     for(const a of Object.values(platforms))if(!a.url.startsWith('https://github.com/COT3RIA/'))throw Error('invalid');
     const raw={id:p.id,name:p.name,version:Object.values(platforms)[0].version,vendor:'COTERIA',...(p.kind==='kits'?platforms.all:{platforms})};
     if(p.kind==='kits'&&p.presentation)Object.assign(raw,{cover:p.presentation.cover,tagline:p.presentation.category,description:p.presentation.description});
     const item=normalizeManifest({[p.kind]:[raw]})[p.kind][0];
     if(!item)continue;
     item.reward=p.reward;item.locked=!p.owned;
     if(item.locked)item.badge=item.reward?{ru:'ПОДПИСКА',en:'SUBSCRIPTION'}:{ru:'ЗАКРЫТО',en:'LOCKED'};
     for(const [platform,a] of Object.entries(item.platforms||{all:item.asset})){
       a.protectedAsset=true;
       a.unlock=async (file,signal)=>{
         if(epoch!==generation||!token||!p.owned)throw Error('Access denied');
         const r=await call('key',{pid:item.id,platform,sha256:a.sha256});
         if(epoch!==generation)throw Error('Access denied');
         await decrypt(file,r.key,signal);
       };
     }
     manifest[p.kind].push(item);
   }
 }
 return {extend,command};
}
module.exports={access,decrypt};

