'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function metrics(url,dir,version,network=fetch){
 const file=path.join(dir,'optional-metrics.json');
 const ready=/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/hub$/.test(url||'');
 let id='',last='',when=0,queue=Promise.resolve(),active;
 try{
   const prev=JSON.parse(fs.readFileSync(file,'utf8'));
   if(ready&&prev.url===url&&/^[a-f0-9]{64}$/.test(prev.id))id=prev.id;
 }catch{}
 const enabled=()=>!!id;
 function change(on){
   if(on===true&&!ready)throw Error('Supabase offline');
   if(on===true){
     if(!id){
       const value=crypto.randomBytes(32).toString('hex');
       fs.writeFileSync(file,JSON.stringify({id:value,url}),{mode:0o600});
       id=value;
     }
   }else{
     id='';last='';active?.abort();fs.rmSync(file,{force:true});
   }
   return {enabled:enabled()};
 }
 function report(catalog,installers,download=null){
   if(!id||!catalog)return queue;
   let installed=[];
   try{
     for(const kind of ['plugins','kits'])for(const item of catalog[kind]){
       if('locked' in item||!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(item.id))continue;
       if(installers[kind].getInstalled(item.id))installed.push(kind+':'+item.id);
     }
   }catch{return queue}
   const event={op:'metrics',device:id,os:process.platform,version,installed:installed.sort(),download};
   const snapshot=JSON.stringify(installed);
   if(!download&&last===snapshot&&Date.now()-when<86400000)return queue;
   last=snapshot;when=Date.now();
   queue=queue.then(async()=>{
     if(!id||event.device!==id)return;
     active=new AbortController();
     const timer=setTimeout(()=>active.abort(),6000);
     try{
       const r=await network(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(event),signal:active.signal});
       if(!r.ok||(await r.json()).error)last='';
     }catch{last=''}finally{clearTimeout(timer);active=null}
   });
   return queue;
 }
 return {enabled,ready,change,report};
}
module.exports={metrics};
