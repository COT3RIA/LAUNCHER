const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Installer } = require('../src/installer');

async function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-scan-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const contents = path.join(root,'ATM.vst3','Contents');
  const exe = path.join(contents,'x86_64-win','ATM.vst3');
  const info = path.join(contents,'Resources','moduleinfo.json');
  fs.mkdirSync(path.dirname(exe),{recursive:true});
  fs.mkdirSync(path.dirname(info),{recursive:true});
  const unpacked = path.join(root,'unpacked');
  fs.mkdirSync(unpacked);
  fs.writeFileSync(path.join(unpacked,process.platform==='darwin'?'test.pkg':'test.exe'),'');
  const instance = new Installer({dataDir:root,tmpDir:root,vst3Dir:root,platformKeys:['win'],
    setup:{scanRoots:[root],run:async()=>0}});
  await instance.init();
  function install(version='1.0.0', metadata=version){
    // Minimal x64 image with a real three-level RT_VERSION resource tree.
    const buf=Buffer.alloc(1024);
    buf.write('MZ');buf.writeUInt32LE(64,60);buf.writeUInt32LE(0x4550,64);buf.writeUInt16LE(0x8664,68);
    buf.writeUInt16LE(1,70);buf.writeUInt16LE(240,84);
    buf.writeUInt16LE(0x20b,88);buf.writeUInt32LE(16,196);
    buf.writeUInt32LE(4096,216);buf.writeUInt32LE(512,220);
    buf.write('.rsrc',328);buf.writeUInt32LE(512,336);buf.writeUInt32LE(4096,340);
    buf.writeUInt32LE(512,344);buf.writeUInt32LE(512,348);
    const r=buf.subarray(512);
    for(const [offset,id,target] of [[0,16,0x80000018],[24,1,0x80000030],[48,1033,72]]){
      r.writeUInt16LE(1,offset+14);r.writeUInt32LE(id,offset+16);r.writeUInt32LE(target,offset+20);
    }
    r.writeUInt32LE(4096+88,72);r.writeUInt32LE(92,76);
    const block=r.subarray(88);
    block.writeUInt16LE(92,0);block.writeUInt16LE(52,2);
    block.write('VS_VERSION_INFO\0',6,'utf16le');block.writeUInt32LE(0xfeef04bd,40);
    const [major,minor,patch]=version.split('.').map(Number);
    block.writeUInt32LE(major*65536+minor,48);block.writeUInt32LE(patch*65536,52);
    fs.writeFileSync(exe,buf);
    writeInfo(metadata);
  }
  function writeInfo(version) {
    fs.writeFileSync(info,JSON.stringify({Name:'ATM',Version:version,'Factory Info':{Vendor:'COTERIA'}}));
  }
  return {instance,install,exe,writeInfo,run:()=>instance.installFromInstaller({id:'atm',version:'1.0.0'}, {},unpacked,()=>{})};
}

test('scan: stale cache and empty bundle do not count',async t=>{
  const {instance,run}=await fixture(t);
  instance.state.atm={installer:true,version:'1.0.0',files:['setup.exe']};
  assert.equal(instance.getInstalled('atm'),null);
  await assert.rejects(run());assert.equal(instance.getInstalled('atm'),null);
});
test('scan: external install, invalid binary, external removal',async t=>{
  const {instance,install,exe}=await fixture(t);
  install();assert.equal(instance.getInstalled('atm').version,'1.0.0');
  fs.writeFileSync(exe,'broken');assert.equal(instance.getInstalled('atm'),null);
  fs.unlinkSync(exe);assert.equal(instance.getInstalled('atm'),null);
});
test('scan: cancel or unchanged setup keeps the previous version',async t=>{
  const {instance,install,run}=await fixture(t);
  install('0.9.0');await assert.rejects(run());
  assert.equal(instance.getInstalled('atm').version,'0.9.0');
  install();await assert.rejects(run());
  instance.setup.run=async()=>2;await assert.rejects(run());
  assert.equal(instance.getInstalled('atm').version,'1.0.0');
});
test('scan: confirmed update and uninstaller use real bundle',async t=>{
  const {instance,install,run,exe}=await fixture(t);
  install('0.8.0');instance.setup.run=async()=>{install();return 0;};
  await run();assert.equal(instance.getInstalled('atm').version,'1.0.0');
  instance.setup.runUninstaller=async name=>{assert.equal(name,'ATM');fs.unlinkSync(exe);return 0;};
  await instance.uninstall('atm');assert.equal(instance.getInstalled('atm'),null);
});

test('scan: manual removal keeps ATM visible until the binary is removed', async t => {
  const {instance,install,exe}=await fixture(t);
  instance.setup.runUninstaller=async()=>404;
  instance.state.atm={installer:true,version:'0.7.0',files:[]};
  assert.equal(instance.getInstalled('atm'),null);
  install();
  assert.deepEqual(await instance.uninstall('atm'),{manual:true});
  assert.equal(instance.getInstalled('atm').version,'1.0.0');
  fs.unlinkSync(exe);
  assert.equal(instance.getInstalled('atm'),null);
});

test('scan: cancelled or skipped binary replacement still offers update after restart',async t=>{
  const {instance,install,writeInfo,run}=await fixture(t);
  install('0.9.0');
  for(const code of [2,0]){
    instance.setup.run=async()=>{writeInfo('1.0.0');return code;};
    await assert.rejects(run());
    assert.equal(instance.getInstalled('atm').version,'0.9.0');
    const root=instance.setup.scanRoots[0];
    const fresh=new Installer({dataDir:root,tmpDir:root,vst3Dir:root,platformKeys:['win'],setup:{scanRoots:[root]}});
    await fresh.init();
    assert.equal(fresh.getInstalled('atm').version,'0.9.0');
  }
  instance.setup.run=async()=>{install('1.0.0');return 0;};
  await run();
  assert.equal(instance.getInstalled('atm').version,'1.0.0');
});

test('scan: stale metadata and truncated version resources cannot confirm update',async t=>{
  const {instance,install,exe}=await fixture(t);
  install('1.0.0','0.9.0');
  assert.equal(instance.getInstalled('atm').version,'0.9.0');
  install();
  fs.truncateSync(exe,650);
  assert.equal(instance.getInstalled('atm'),null);
});
