const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const sharp = require('sharp');
const { createSetupSharesModel, fingerprint } = require('../src/modules/setup-shares/setup-shares.model');
const { createSetupSharesRouter, saveImage, moderationSchema } = require('../src/modules/setup-shares/setup-shares.routes');
const { errorHandler } = require('../src/middlewares/error-handler');
const uuid = '67bb4435-d304-4ec9-a1ce-233672881123';
function database(handler) {
  const events = []; const connection = { execute: handler, beginTransaction: async()=>events.push('begin'),commit:async()=>events.push('commit'),rollback:async()=>events.push('rollback'),release:()=>events.push('release') };
  return { execute:handler,getConnection:async()=>connection,events };
}
test('fingerprint canonicalizes object keys and detects selected scene differences',()=> {
  assert.equal(fingerprint({ b:2,a:1 }),fingerprint({ a:1,b:2 }));
  assert.notEqual(fingerprint({ wallColor:'#000000' }),fingerprint({ wallColor:'#ffffff' }));
});
test('source ownership is checked in database before reading private workspace',async()=> {
  let params; const db = database(async(sql,args)=>{ assert.match(sql,/user_id = \? FOR UPDATE/);params=args;return [[]]; });
  await assert.rejects(createSetupSharesModel(db).source('2','1','bedroom'),{statusCode:404}); assert.deepEqual(params,['1','2']);assert.deepEqual(db.events,['begin','rollback','release']);
});
test('rating locks published share, upserts unique member score and reads aggregate',async()=> {
  const calls=[]; const db=database(async(sql,args)=>{calls.push([sql,args]); if(sql.startsWith('SELECT id,'))return [[{id:1,user_id:2,status:'published'}]];if(sql.includes('AVG(stars)'))return [[{averageRating:'4.5',ratingCount:2}]];return [{}];});
  assert.deepEqual(await createSetupSharesModel(db).rate(uuid,'3',5),{rating:5,averageRating:4.5,ratingCount:2});
  assert.match(calls[0][0],/FOR UPDATE/);assert.match(calls[1][0],/ON DUPLICATE KEY UPDATE/);assert.deepEqual(db.events,['begin','commit','release']);
});
test('self rating and hidden share rating fail before write',async()=> {
  for(const row of [{id:1,user_id:3,status:'published'},{id:1,user_id:2,status:'hidden'}]) {
    let count=0;const db=database(async()=>{count++;return [[row]];});await assert.rejects(createSetupSharesModel(db).rate(uuid,'3',5));assert.equal(count,1);assert.ok(db.events.includes('rollback'));
  }
});
test('admin cannot restore owner withdrawn post; owner cannot withdraw hidden post',async()=> {
  for(const [status,action,admin] of [['withdrawn','restore',true],['hidden','withdraw',false]]) {
    const db=database(async()=>[[{ id:1,user_id:2,status }]]);await assert.rejects(createSetupSharesModel(db).change('1','2',action,'reason',admin),{statusCode:409});
  }
  assert.equal(moderationSchema.safeParse({action:'hide',reason:' '}).success,false);
});
test('public detail filters status and does not expose private IDs or snapshot',async()=> {
  const db=database(async(sql)=> { assert.match(sql,/s.status='published'/);return [[{id:1,user_id:7,public_id:uuid,title:'Desk',author_name:'Member',snapshot:{private:true},image_file:'file.webp'}]]; });
  const result=await createSetupSharesModel(db).find(uuid);assert.equal(result.share.id,undefined);assert.equal(result.share.userId,undefined);assert.equal(result.share.snapshot,undefined);
});
test('invalid and oversized images rejected; PNG reencoded to private WebP',async()=> {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'setup-share-'));
  try {
    await assert.rejects(saveImage({size:5,buffer:Buffer.from('bad')},dir),{statusCode:400});
    await assert.rejects(saveImage({size:2097153,buffer:Buffer.from('bad')},dir),{statusCode:413});
    const buffer=await sharp({create:{width:4,height:4,channels:3,background:'#ffffff'}}).png().toBuffer();const filename=await saveImage({buffer,size:buffer.length},dir);
    assert.equal((await sharp(await fs.readFile(path.join(dir,filename))).metadata()).format,'webp');assert.match(filename,/^[a-f0-9-]+\.webp$/);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});
test('API protects member/admin routes and validates rating/origin',async()=> {
  let role='member';let calls=0;
  const app=express();app.use(express.json());app.use('/api',createSetupSharesRouter({model:{rate:async()=>{calls++;return {};}},authenticate:(req,res,next)=>{req.auth={user:{id:'3',role,accountStatus:'active',emailVerifiedAt:new Date()}};next();}}));app.use(errorHandler);
  const server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));const base='http://127.0.0.1:'+server.address().port;
  try {
    role='order_support_staff';assert.equal((await fetch(base+'/api/admin/setup-shares')).status,403);
    role='member';assert.equal((await fetch(base+'/api/setup-shares/'+uuid+'/rating',{method:'PUT',headers:{'Content-Type':'application/json',Origin:'https://evil.invalid'},body:'{"stars":5}'})).status,403);assert.equal(calls,0);
  } finally { await new Promise(resolve=>server.close(resolve)); }
});
test('source freezes selected room only and defaults old wall color',async()=> {
  const scene={ version:2,deskColor:'oak',cabinetColor:'oak',present:[],furniture:Object.fromEntries(['desk','cabinet','bed','chair','rug','plant'].map(k=>[k,{x:0,z:0,rotation:0}])),products:{} };
  const workspace={version:2,activeSceneId:'bedroom',scenes:{bedroom:scene,window:scene,balcony:scene}};
  const db=database(async(sql)=> {
    if(sql.includes('workspace_state'))return [[{workspace_state:workspace}]];
    if(sql.startsWith('SELECT id FROM room_templates'))return [[{id:1}]];
    if(sql.includes('FROM room_templates r'))return [[{id:1,slug:'bedroom',name:'Room',roomConfig:{width:4},isActive:1}]];
    if(sql.includes('FROM room_template_furniture'))return [[]];
    if(sql.includes('SELECT id FROM furniture_assets'))return [[]];
    throw new Error('Unexpected SQL '+sql);
  });
  const result=await createSetupSharesModel(db).source('1','2','bedroom');
  assert.equal(result.snapshot.scene.wallColor,'#e9e2d9');assert.equal(result.snapshot.scenes,undefined);assert.equal(result.snapshot.metadata.rooms.length,1);assert.equal(result.snapshot.metadata.rooms[0].slug,'bedroom');assert.equal(result.fingerprint.length,64);
});
test('frozen fallback metadata matches renderer presets and ignores stock in identity',async()=> {
  const vm=require('node:vm');const context={};vm.runInNewContext(await fs.readFile(path.join(__dirname,'../../js/setup-3d-presets.js'),'utf8'),context);
  const {freezeDefaults}=require('../src/modules/setup-shares/setup-shares.defaults');
  for(const scene of context.GocDeskStudioPresets.scenes) {
    const room={roomConfig:null};const assets=freezeDefaults(room,[],scene.id);
    assert.equal(room.roomConfig.backWindow,scene.backWindow);assert.equal(room.roomConfig.balcony,scene.balcony);
    assert.equal(JSON.stringify(room.roomConfig.cameraPresets),JSON.stringify(scene.cameraPresets));
    for(const asset of assets) {const expected=context.GocDeskStudioPresets.FURNITURE[asset.rendererKey];assert.equal(asset.dimensions.width,expected.width);assert.equal(asset.dimensions.height,expected.height);assert.equal(asset.dimensions.depth,expected.depth);}
  }
  assert.equal(fingerprint({scene:{wallColor:'#fff'},products:[{price:1,stockQuantity:1}]}),fingerprint({scene:{wallColor:'#fff'},products:[{price:2,stockQuantity:0}]}));
});
test('duplicate furniture renderer winner follows public name/id ordering, not SQL IN order',()=> {
  const {orderAssets}=require('../src/modules/setup-shares/setup-shares.model');
  const {freezeDefaults}=require('../src/modules/setup-shares/setup-shares.defaults');
  const fetched=[{id:'2',rendererType:'procedural',rendererKey:'desk',isActive:true,dimensions:{width:2,depth:1,height:1}},{id:'9',rendererType:'procedural',rendererKey:'desk',isActive:true,dimensions:{width:9,depth:1,height:1}}];
  const ordered=orderAssets([{id:'9'},{id:'2'}],fetched);
  assert.deepEqual(ordered.map(asset=>asset.id),['9','2']);
  assert.equal(freezeDefaults({roomConfig:null},ordered,'bedroom').find(asset=>asset.rendererKey==='desk').dimensions.width,2);
});
