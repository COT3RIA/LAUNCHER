const fs=require('fs'),path=require('path'),cp=require('child_process');
module.exports=async function(context){
 if(context.electronPlatformName!=='win32')return;
 const root=context.packager.projectDir;
 const file=p=>path.join(root,p);
 function bytes(dir){
  return fs.readdirSync(dir,{withFileTypes:true}).reduce((total,f)=>{
   const p=path.join(dir,f.name);
   return total+(f.isDirectory()?bytes(p):fs.statSync(p).size);
  },0);
 }
 const version=require(file('package.json')).version;
 const generated=file('build/SignatureVersion.cs');
 fs.writeFileSync(generated,'[assembly:System.Reflection.AssemblyVersion("'+version+'.0")]\nstatic class Payload {public const long Size='+bytes(context.appOutDir)+'L;}');
 const csc=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
 cp.execFileSync(csc,['/nologo','/utf8output','/target:winexe','/optimize+','/codepage:65001','/win32icon:'+file('build/icon.ico'),'/resource:'+file('renderer/wordmark.png')+',logo','/out:'+file('build/Signature.exe'),'/r:System.Drawing.dll','/r:System.Windows.Forms.dll',file('build/Signature.cs'),generated],{cwd:root,stdio:'inherit'});
}

