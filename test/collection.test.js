import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ChannelType,MessageFlags,PermissionFlagsBits} from 'discord.js';
import {CLUB_GUILD} from '../src/panel-control.js';
import {HOUSE_KEY,HOUSE_STAFF,HOUSE_CHANNEL} from '../src/house-management.js';
import {NIGHTSHIFT_KEY} from '../src/nightshift.js';
import {Store} from '../src/store.js';
import {commands} from '../src/commands.js';
import {COLLECTION_KEY,COLLECTION_CHANNEL,ARTWORK_SIZE,ARTWORK_SHA256,DESTINATIONS,authorizedCollection,
 configuredDestination,validateCollection,approvedCollectionArtwork,downloadCollectionArtwork,
 buildCollection,publishCollection,collectionStatus,collectionDiagnostic} from '../src/collection.js';
const ID=COLLECTION_CHANNEL,BOT='222222222222222222',OWNER='333333333333333333',MSG='444444444444444444',NONCE='555555555555555555',OLD='666666666666666666';
const missing=()=>Object.assign(Error('missing'),{status:404,code:10008});
function fixture(store=new Store()){
  let sends=0;const house={state:'installed',messageId:OLD,channelId:HOUSE_CHANNEL};store.set(HOUSE_KEY,house);const nightshift={state:'installed',messageId:OLD,channelId:'1577205569993973843'};store.set(NIGHTSHIFT_KEY,nightshift);
  const message={id:MSG,channelId:ID,author:{id:BOT},pinned:false,url:'https://discord.com/channels/'+CLUB_GUILD+'/'+ID+'/'+MSG,async pin(){this.pinned=true;}};
  const channel={id:ID,guildId:CLUB_GUILD,name:'👑・𝗖𝗢𝗟𝗟𝗘𝗖𝗧𝗜𝗢𝗡',type:ChannelType.GuildText,guild:{members:{me:{id:BOT}}},permissionsFor:()=>({has:()=>true}),
    messages:{fetch:async opts=>opts.message?message:new Map()},
    send:async payload=>{sends++;assert.equal(store.get(COLLECTION_KEY).state,'pending');assert.equal(payload.enforceNonce,true);return message;}};
  const args={channel,channelId:ID,store,botId:BOT,actorId:OWNER,nonce:NONCE,load:async()=>Buffer.from('fixture')};
  return {channel,args,store,message,house,nightshift,sends:()=>sends};
}
test('Collection owner-only exact guild and staff authorization',()=>{
 const i={guildId:CLUB_GUILD,channelId:HOUSE_STAFF,guild:{id:CLUB_GUILD,ownerId:OWNER},user:{id:OWNER},memberPermissions:{has:p=>p===PermissionFlagsBits.Administrator}};
 assert.equal(authorizedCollection(i,CLUB_GUILD),true);
 for(const change of [{channelId:ID},{user:{id:BOT}},{guildId:'wrong'},{memberPermissions:{has:()=>false}}])assert.equal(authorizedCollection({...i,...change},CLUB_GUILD),false);
});
test('unconfigured and protected destinations fail closed',()=>{for(const id of ['', 'bad',HOUSE_CHANNEL,HOUSE_STAFF,'1577205569993973843','111111111111111111'])assert.throws(()=>configuredDestination(id));assert.equal(configuredDestination(ID),ID);});
test('channel identity validates exact guild ID type and name',async()=>{
 const f=fixture();const guild={id:CLUB_GUILD,channels:{fetch:async()=>f.channel}};
 assert.equal(await validateCollection(guild,ID),f.channel);
 for(const change of [{id:OLD},{guildId:'wrong'},{name:'welcome'},{type:ChannelType.PublicThread}]){
   await assert.rejects(validateCollection({...guild,channels:{fetch:async()=>({...f.channel,...change})}},ID));
 }
});
test('approved panel serializes exact three links and native components without mentions',()=>{
 const p=buildCollection(Buffer.from('fixture')),json=p.components[0].toJSON();
 assert.equal(p.flags,MessageFlags.IsComponentsV2);assert.equal(json.accent_color,0xD4AF37);
 const links=json.components.filter(c=>c.type===1).flatMap(c=>c.components);
 assert.deepEqual(links.map(b=>b.url),DESTINATIONS.filter(d=>d.url).map(d=>d.url));assert.ok(links.every(b=>b.style===5&&!b.custom_id));assert.deepEqual(p.allowedMentions,{parse:[]});
});
test('exact Collection fingerprint and mismatched bytes rejected',()=>{assert.equal(ARTWORK_SIZE,2063597);assert.equal(ARTWORK_SHA256,'0a679e6d959dbcaf2055c0df7926c08fd60b0efd0cbc71e7c8c1edd42f213404');assert.equal(approvedCollectionArtwork(Buffer.alloc(ARTWORK_SIZE)),false);});
test('artwork missing wrong size or untrusted origin rejects before network',async()=>{
 const base={id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://example.com/attachments/'+ID+'/'+MSG+'/a.png'};
 for(const a of [null,{...base,size:1},base])await assert.rejects(downloadCollectionArtwork(a,()=>assert.fail('network called')));
});
test('CDN download forbids redirects and enforces size and hash',async()=>{
 const a={id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://cdn.discordapp.com/attachments/'+ID+'/'+MSG+'/a.png'};
 for(const size of [ARTWORK_SIZE,ARTWORK_SIZE+1])await assert.rejects(downloadCollectionArtwork(a,async(_,o)=>{assert.equal(o.redirect,'error');return new Response(Buffer.alloc(size));}));
});
test('installation persists intent and does not overwrite House; repeat never sends twice',async()=>{
 const f=fixture();assert.equal((await publishCollection(f.args)).created,true);assert.equal((await publishCollection(f.args)).created,false);
 assert.equal(f.sends(),1);assert.equal(f.store.get(HOUSE_KEY),f.house);assert.equal(f.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.equal(f.store.get(COLLECTION_KEY).messageId,MSG);
 assert.match(await collectionStatus(f.args),/pinned: true/);
});
test('history or permissions failure prevents first installation',async()=>{
 const f=fixture();f.channel.permissionsFor=()=>({has:()=>false});await assert.rejects(publishCollection(f.args),/permissions/);
 f.channel.permissionsFor=()=>({has:()=>true});f.channel.messages.fetch=async()=>new Map([['existing',f.message]]);
 await assert.rejects(publishCollection(f.args),/not empty/);assert.equal(f.sends(),0);assert.equal(f.store.get(COLLECTION_KEY),undefined);
});
test('storage failure before send leaves no panel',async()=>{
 const f=fixture();f.store.set=()=>{throw Error('disk');};await assert.rejects(publishCollection(f.args),/persist/);assert.equal(f.sends(),0);
});
test('failed send quarantines across actual Store reload and does not affect House',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'collection-'));try{
 const file=join(dir,'store.json'),f=fixture(new Store(file));let calls=0;
 f.channel.send=async()=>{calls++;throw Error('secret provider error');};
 await assert.rejects(publishCollection(f.args));f.args.store=new Store(file);
 await assert.rejects(publishCollection(f.args));assert.equal(calls,1);
 assert.equal(f.args.store.get(COLLECTION_KEY).state,'pending');assert.deepEqual(f.args.store.get(HOUSE_KEY),f.house);assert.deepEqual(f.args.store.get(NIGHTSHIFT_KEY),f.nightshift);
 assert.equal(collectionDiagnostic(Error('secret'),f.args.store).code,'QUARANTINED');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('pin failure preserves installed record and allows only pin retry',async()=>{
 const f=fixture();f.message.pin=async()=>{throw Error('forbidden');};
 assert.equal((await publishCollection(f.args)).pinned,false);
 f.message.pin=async()=>{f.message.pinned=true;};assert.equal((await publishCollection(f.args)).pinned,true);assert.equal(f.sends(),1);
});
test('read-only status detects missing or foreign recorded message',async()=>{
 const f=fixture();await publishCollection(f.args);f.channel.messages.fetch=async()=>{throw missing();};
 await assert.rejects(collectionStatus(f.args),e=>collectionDiagnostic(e,f.store).code==='PANEL_MISSING');
 f.channel.messages.fetch=async()=>({...f.message,author:{id:OWNER}});await assert.rejects(collectionStatus(f.args),/ownership/);assert.equal(f.sends(),1);
});
test('recovery requires exact missing record and empty history; retains old record',async()=>{
 const f=fixture(),prior={state:'installed',channelId:ID,messageId:OLD};f.store.set(COLLECTION_KEY,prior);
 f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map();};
 await assert.rejects(publishCollection({...f.args,recoveryId:MSG}),/exact recorded/);
 assert.equal((await publishCollection({...f.args,recoveryId:OLD})).created,true);
 assert.deepEqual(f.store.get(COLLECTION_KEY).supersededRecord,prior);assert.equal(f.sends(),1);
});
test('recovery never treats forbidden timeout or unknown channel as absence',async()=>{
 const f=fixture(),prior={state:'installed',channelId:ID,messageId:OLD};f.store.set(COLLECTION_KEY,prior);
 for(const error of [Error('timeout'),{status:403,code:50013},{status:404,code:10003}]){
 f.channel.messages.fetch=async()=>{throw error;};await assert.rejects(publishCollection({...f.args,recoveryId:OLD}),/not be retrieved/);}
 assert.equal(f.sends(),0);assert.equal(f.store.get(COLLECTION_KEY),prior);
});
test('recovery rechecks after artwork load and refuses nonempty room',async()=>{
 const f=fixture();f.store.set(COLLECTION_KEY,{state:'installed',channelId:ID,messageId:OLD});
 f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map();};
 f.args.load=async()=>{f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map([['existing',f.message]]);};return Buffer.from('fixture');};
 await assert.rejects(publishCollection({...f.args,recoveryId:OLD}),/not empty/);assert.equal(f.sends(),0);
});
test('new commands do not remove House or existing Bouncer command',()=>{
 const opts=commands.find(c=>c.name==='bouncer').options;
 for(const n of ['house','house-recover','gate','nightshift','nightshift-status','nightshift-recover','collection','collection-status','collection-recover'])assert.ok(opts.some(o=>o.name===n));
 assert.deepEqual(opts.find(o=>o.name==='collection-recover').options.map(o=>[o.name,o.required]),[['message-id',true],['artwork',true]]);
});

test('prelaunch panel has no marketplace, purchase, mint or merchandise checkout button',()=>{
 const p=buildCollection(Buffer.from('fixture')).components[0].toJSON();
 assert.equal(DESTINATIONS.filter(d=>d.url).length,3);
 assert.deepEqual(DESTINATIONS.filter(d=>d.url).map(d=>d.url),['https://trustline-terry.xyz/collection/','https://trustline-terry.xyz/terry/','https://discord.com/channels/'+CLUB_GUILD+'/1554584541186883686']);
 assert.match(JSON.stringify(p),/No official Genesis mint is currently announced/);
 assert.match(JSON.stringify(p),/IN DEVELOPMENT/);
});
