import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { CLUB_GUILD } from '../src/panel-control.js';
import { Store } from '../src/store.js';
import { commands } from '../src/commands.js';
import { HOUSE_CHANNEL, HOUSE_STAFF, HOUSE_THREADS, HOUSE_KEY, ARTWORK_SIZE, ARTWORK_SHA256, houseDiagnostic, isMissingPanel,
  authorizedHouse, validateHouse, approvedArtwork, downloadArtwork, buildHouse, publishHouse, houseStatus } from '../src/house-management.js';

const OWNER='111111111111111111', BOT='222222222222222222', MSG='333333333333333333', NONCE='444444444444444444';
const identity=()=>({guildId:CLUB_GUILD,channelId:HOUSE_STAFF,guild:{id:CLUB_GUILD,ownerId:OWNER},user:{id:OWNER},
  memberPermissions:{has: p=>p===PermissionFlagsBits.Administrator}});
const fixture=()=>{
  const store=new Store(); let sends=0,pins=0;
  const message={id:MSG,author:{id:BOT},channelId:HOUSE_CHANNEL,pinned:false,async pin(){pins++;this.pinned=true;}};
  const channel={id:HOUSE_CHANNEL,guildId:CLUB_GUILD,type:ChannelType.GuildText,messages:{fetch:async()=>message},send:async p=>{
    sends++; assert.equal(store.get(HOUSE_KEY).state,'pending'); assert.equal(p.nonce,NONCE); assert.equal(p.enforceNonce,true);return message;
  }};
  return {store,channel,message,args:{store,channel,botId:BOT,actorId:OWNER,nonce:NONCE,load:async()=>Buffer.from('fixture')},sends:()=>sends,pins:()=>pins};
};
const guild=()=>({id:CLUB_GUILD,channels:{fetch:async id=>id===HOUSE_CHANNEL?{id,guildId:CLUB_GUILD,type:ChannelType.GuildText}:{id,guildId:CLUB_GUILD,parentId:HOUSE_CHANNEL,type:ChannelType.PublicThread}}});

test('owner, administrator, guild and exact staff channel required',()=>{
  assert.equal(authorizedHouse(identity(),CLUB_GUILD),true);
  for(const change of [{guildId:'wrong'},{channelId:HOUSE_CHANNEL},{user:{id:BOT}},{memberPermissions:{has:()=>false}},{guild:{id:CLUB_GUILD,ownerId:BOT}}])
    assert.equal(authorizedHouse({...identity(),...change},CLUB_GUILD),false);
  assert.equal(authorizedHouse(identity(),'wrong'),false);
});
test('only approved three public threads under exact House',async()=>{
  assert.equal((await validateHouse(guild())).id,HOUSE_CHANNEL);
  for(const change of [{parentId:'wrong'},{guildId:'wrong'},{type:ChannelType.PrivateThread},{id:'wrong'}]){
    const g=guild(),fetch=g.channels.fetch;g.channels.fetch=async id=>id===HOUSE_THREADS[0].id?{...await fetch(id),...change}:fetch(id);
    await assert.rejects(validateHouse(g));
  }
});
test('panel native V2, exact links and no custom interaction or mentions',()=>{
  const p=buildHouse(Buffer.from('fixture'));
  assert.equal(p.flags,MessageFlags.IsComponentsV2);
  const json=p.components[0].toJSON();assert.equal(json.accent_color,0xD4AF37);
  const buttons=json.components.filter(x=>x.type===1).flatMap(x=>x.components);
  assert.deepEqual(buttons.map(x=>x.url),HOUSE_THREADS.map(t=>'https://discord.com/channels/'+CLUB_GUILD+'/'+t.id));
  assert.ok(buttons.every(x=>x.style===5&&!x.custom_id));assert.deepEqual(p.allowedMentions,{parse:[]});
});
test('commands additive and attachment optional for idempotent recheck',()=>{
  const b=commands.find(c=>c.name==='bouncer');
  assert.ok(b.options.some(o=>o.name==='gate'));assert.ok(b.options.some(o=>o.name==='house-code'));
  assert.ok(b.options.some(o=>o.name==='house-status'));
  const a=b.options.find(o=>o.name==='house').options[0];assert.equal(a.type,11);assert.notEqual(a.required,true);
});
test('exact hash rejects wrong bytes even at approved length',()=>assert.equal(approvedArtwork(Buffer.alloc(ARTWORK_SIZE)),false));
test('untrusted artwork origin rejected without network',async()=>{
  await assert.rejects(downloadArtwork({id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://example.com/attachments/'+OWNER+'/'+MSG+'/a.png'},()=>assert.fail('network called')));
});
test('CDN redirects forbidden and oversized response rejected',async()=>{
  await assert.rejects(downloadArtwork({id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://cdn.discordapp.com/attachments/'+OWNER+'/'+MSG+'/a.png'},async(_,opts)=>{
    assert.equal(opts.redirect,'error');return new Response(Buffer.alloc(ARTWORK_SIZE+1));
  }),/exceeds/);
});
test('same-size wrong image from CDN rejected',async()=>{
  await assert.rejects(downloadArtwork({id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://cdn.discordapp.com/ephemeral-attachments/'+OWNER+'/'+MSG+'/a.png'},async()=>new Response(Buffer.alloc(ARTWORK_SIZE))),/does not match/);
});
test('persist before send, duplicate install returns same message',async()=>{
  const f=fixture();assert.equal((await publishHouse(f.args)).created,true);
  assert.equal((await publishHouse(f.args)).created,false);assert.equal(f.sends(),1);assert.equal(f.pins(),1);
  assert.equal(f.store.get(HOUSE_KEY).messageId,MSG);
});
test('pre-send storage failure sends nothing',async()=>{
  const f=fixture();f.store.set=()=>{throw Error('disk');};await assert.rejects(publishHouse(f.args));assert.equal(f.sends(),0);
});
test('uncertain send leaves pending and refuses subsequent send',async()=>{
  const f=fixture();let calls=0;f.channel.send=async()=>{calls++;throw Error('uncertain');};
  await assert.rejects(publishHouse(f.args));await assert.rejects(publishHouse(f.args),/quarantined/);
  assert.equal(calls,1);assert.match(houseStatus(f.store),/quarantined/);
});
test('post-send persistence failure quarantines without deleting',async()=>{
  const f=fixture();const set=f.store.set.bind(f.store);f.store.set=(k,v)=>{if(v.state==='installed')throw Error('disk');set(k,v);};
  await assert.rejects(publishHouse(f.args));await assert.rejects(publishHouse(f.args),/quarantined/);assert.equal(f.sends(),1);
});
test('foreign existing panel fails closed and is never pinned',async()=>{
  const f=fixture();await publishHouse(f.args);f.message.author.id=OWNER;f.message.pinned=false;
  await assert.rejects(publishHouse(f.args),/ownership/);assert.equal(f.sends(),1);assert.equal(f.pins(),1);
});
test('wrong channel denied before load or send',async()=>{
  const f=fixture();f.channel.id='wrong';await assert.rejects(publishHouse(f.args),/destination/);assert.equal(f.sends(),0);
});
test('pin failure does not resend and pin can be retried',async()=>{
  const f=fixture();f.message.pin=async()=>{throw Error('permission');};
  assert.equal((await publishHouse(f.args)).pinned,false);f.message.pin=async()=>{f.message.pinned=true;};
  assert.equal((await publishHouse(f.args)).pinned,true);assert.equal(f.sends(),1);
});

test('installed panel persists across real Store reload without duplicate send', async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bouncer-house-'));
  try {
    const file=join(dir,'bouncer.json'), f=fixture(), disk=new Store(file);
    f.args.store=disk; let sends=0;
    f.channel.send=async()=>{sends++;assert.equal(new Store(file).get(HOUSE_KEY).state,'pending');return f.message;};
    await publishHouse(f.args);
    f.args.store=new Store(file);
    assert.equal((await publishHouse(f.args)).created,false);
    assert.equal(sends,1);
    assert.equal(f.args.store.get(HOUSE_KEY).messageId,MSG);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
test('uncertain install stays quarantined after real Store reload', async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bouncer-house-'));
  try {
    const file=join(dir,'bouncer.json'), f=fixture();
    f.args.store=new Store(file);let sends=0;
    f.channel.send=async()=>{sends++;throw Error('unknown delivery outcome');};
    await assert.rejects(publishHouse(f.args));
    f.args.store=new Store(file);
    await assert.rejects(publishHouse(f.args),/quarantined/);
    assert.equal(sends,1);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('current artwork fingerprint and obsolete artwork rejected before download',async()=>{
  assert.equal(ARTWORK_SIZE,2249737);
  assert.equal(ARTWORK_SHA256,'cdc5ef10b2ffb6bd97e3ee9f1646b2f686b6c1f2cf69dc93a64e472c6390146e');
  await assert.rejects(downloadArtwork({id:MSG,size:2751648,contentType:'image/png'},()=>assert.fail('network called')),e=>houseDiagnostic(e,new Store()).code==='ARTWORK_METADATA');
});
test('missing artwork produces specific error',async()=>{
  await assert.rejects(downloadArtwork(null,()=>assert.fail('network called')),e=>houseDiagnostic(e,new Store()).code==='ARTWORK_MISSING');
});
test('thread fetch diagnostic names destination without exposing provider data',async()=>{
  const g=guild(),get=g.channels.fetch;
  g.channels.fetch=async id=>{if(id===HOUSE_THREADS[1].id)throw Error('secret provider URL');return get(id);};
  await assert.rejects(validateHouse(g),e=>{
    const r=houseDiagnostic(e,new Store());
    return r.code==='THREAD_FETCH' && r.message.includes(HOUSE_THREADS[1].id) && !r.message.includes('secret');
  });
});
test('diagnostics redact unexpected exceptions and preserve quarantine',()=>{
  const store=new Store(),error=Error('secret URL');
  assert.equal(houseDiagnostic(error,store).code,'UNEXPECTED');
  assert.ok(!houseDiagnostic(error,store).message.includes('secret'));
  store.set(HOUSE_KEY,{state:'pending',channelId:HOUSE_CHANNEL});
  assert.equal(houseDiagnostic(error,store).code,'QUARANTINED');
  assert.match(houseDiagnostic(error,store).message,/Do not resend/);
});

const recoveredId='555555555555555555';
const missing=()=>Object.assign(Error('Unknown Message'),{status:404,code:10008});
function recoveryFixture(){
  const f=fixture();
  const prior={state:'installed',channelId:HOUSE_CHANNEL,messageId:MSG,artworkSha256:'old',actorId:OWNER};
  f.store.set(HOUSE_KEY,prior);
  f.channel.guild={members:{me:{id:BOT}}};
  f.channel.permissionsFor=()=>({has:()=>true});
  f.channel.messages.fetch=async opts=>{if(opts.message)throw missing();return new Map();};
  f.message.id=recoveredId;
  f.args.recoveryId=MSG;
  return {...f,prior};
}
test('absence requires exact Discord Unknown Message and HTTP 404',()=>{
  assert.equal(isMissingPanel(missing()),true);
  for(const e of [{code:10008},{status:404},{status:403,code:10008},{status:404,code:10003},{status:403,code:50013}])assert.equal(isMissingPanel(e),false);
});
test('missing panel ordinary install refuses to resend',async()=>{
  const f=recoveryFixture();delete f.args.recoveryId;
  await assert.rejects(publishHouse(f.args),e=>houseDiagnostic(e,f.store).code==='PANEL_MISSING');
  assert.equal(f.sends(),0);assert.equal(f.store.get(HOUSE_KEY),f.prior);
});
test('explicit recovery replaces only confirmed missing panel and preserves original record',async()=>{
  const f=recoveryFixture();
  assert.equal((await publishHouse(f.args)).created,true);
  assert.equal(f.sends(),1);
  assert.deepEqual(f.store.get(HOUSE_KEY).supersededRecord,f.prior);
  assert.equal(f.store.get(HOUSE_KEY).messageId,recoveredId);
  await assert.rejects(publishHouse(f.args),/exact recorded/);
  assert.equal(f.sends(),1);
});
test('recovery refuses wrong ID, missing record and quarantined record',async()=>{
  for(const mode of ['wrong','missing','pending']){
    const f=recoveryFixture();
    if(mode==='wrong')f.args.recoveryId=recoveredId;
    if(mode==='missing')f.store.set(HOUSE_KEY,null);
    if(mode==='pending')f.store.set(HOUSE_KEY,{...f.prior,state:'pending'});
    await assert.rejects(publishHouse(f.args),/exact recorded/);assert.equal(f.sends(),0);
  }
});
test('recovery rejects permissions and generic provider errors',async()=>{
  const f=recoveryFixture();f.channel.permissionsFor=()=>({has:()=>false});
  await assert.rejects(publishHouse(f.args),/permissions/);
  f.channel.permissionsFor=()=>({has:()=>true});
  for(const error of [Object.assign(Error('Forbidden'),{status:403,code:50013}),Error('timeout'),Object.assign(Error('Unknown Channel'),{status:404,code:10003})]){
    f.channel.messages.fetch=async()=>{throw error;};
    await assert.rejects(publishHouse(f.args),e=>houseDiagnostic(e,f.store).code==='PANEL_FETCH');
  }
  assert.equal(f.sends(),0);assert.equal(f.store.get(HOUSE_KEY),f.prior);
});
test('recovery rejects existing recorded panel or nonempty history',async()=>{
  const f=recoveryFixture();f.channel.messages.fetch=async()=>f.message;
  await assert.rejects(publishHouse(f.args),/still exists/);
  f.channel.messages.fetch=async opts=>{if(opts.message)throw missing();return new Map([['existing',f.message]]);};
  await assert.rejects(publishHouse(f.args),/contains messages/);
  assert.equal(f.sends(),0);
});
test('recovery rechecks absence after artwork load',async()=>{
  const f=recoveryFixture();
  f.args.load=async()=>{f.channel.messages.fetch=async()=>f.message;return Buffer.from('fixture');};
  await assert.rejects(publishHouse(f.args),/still exists/);assert.equal(f.sends(),0);
});
test('uncertain recovery preserves superseded record and quarantine across disk reload',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bouncer-house-recover-'));
  try{
    const f=recoveryFixture(),file=join(dir,'bouncer.json'),disk=new Store(file);
    disk.set(HOUSE_KEY,f.prior);f.args.store=disk;
    f.channel.send=async()=>{throw Error('ambiguous send');};
    await assert.rejects(publishHouse(f.args));
    f.args.store=new Store(file);
    const p=f.args.store.get(HOUSE_KEY);assert.equal(p.state,'pending');assert.deepEqual(p.supersededRecord,f.prior);
    await assert.rejects(publishHouse(f.args),/exact recorded/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('recovery slash command requires message ID and artwork',()=>{
  const sub=commands.find(c=>c.name==='bouncer').options.find(o=>o.name==='house-recover');
  assert.deepEqual(sub.options.map(o=>[o.name,o.required]),[['message-id',true],['artwork',true]]);
});
