import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ChannelType,MessageFlags,PermissionFlagsBits} from 'discord.js';
import {CLUB_GUILD} from '../src/panel-control.js';
import {HOUSE_KEY,HOUSE_STAFF,HOUSE_CHANNEL} from '../src/house-management.js';
import {COLLECTION_KEY} from '../src/collection.js';
import {NIGHTSHIFT_KEY} from '../src/nightshift.js';
import {Store} from '../src/store.js';
import {commands} from '../src/commands.js';
import {LOUNGE_KEY,LOUNGE_CHANNEL,VELVET_CHANNEL,ARTWORK_SIZE,ARTWORK_SHA256,DESTINATIONS,authorizedLounge,
 configuredDestination,validateLounge,approvedLoungeArtwork,downloadLoungeArtwork,
 buildLounge,publishLounge,loungeStatus,loungeDiagnostic,verifyFirstInstallHistory} from '../src/lounge.js';
const ID=LOUNGE_CHANNEL,BOT='222222222222222222',OWNER='333333333333333333',MSG='444444444444444444',NONCE='555555555555555555',OLD='666666666666666666';
const missing=()=>Object.assign(Error('missing'),{status:404,code:10008});
function fixture(store=new Store()){
  let sends=0;const house={state:'installed',messageId:OLD,channelId:HOUSE_CHANNEL};store.set(HOUSE_KEY,house);const nightshift={state:'installed',messageId:OLD,channelId:'1577205569993973843'};store.set(NIGHTSHIFT_KEY,nightshift);const collection={state:'installed',messageId:OLD,channelId:'1577205863754637472'};store.set(COLLECTION_KEY,collection);
  const message={id:MSG,channelId:ID,author:{id:BOT},pinned:false,url:'https://discord.com/channels/'+CLUB_GUILD+'/'+ID+'/'+MSG,async pin(){this.pinned=true;}};
  const channel={id:ID,guildId:CLUB_GUILD,name:'🍸・𝗟𝗢𝗨𝗡𝗚𝗘',type:ChannelType.GuildText,guild:{members:{me:{id:BOT}}},permissionsFor:()=>({has:()=>true}),
    messages:{fetch:async opts=>opts.message?message:new Map()},
    send:async payload=>{sends++;assert.equal(store.get(LOUNGE_KEY).state,'pending');assert.equal(payload.enforceNonce,true);return message;}};
  const args={channel,channelId:ID,store,botId:BOT,actorId:OWNER,nonce:NONCE,load:async()=>Buffer.from('fixture')};
  return {channel,args,store,message,house,nightshift,collection,sends:()=>sends};
}
test('Lounge owner-only exact guild and staff authorization',()=>{
 const i={guildId:CLUB_GUILD,channelId:HOUSE_STAFF,guild:{id:CLUB_GUILD,ownerId:OWNER},user:{id:OWNER},memberPermissions:{has:p=>p===PermissionFlagsBits.Administrator}};
 assert.equal(authorizedLounge(i,CLUB_GUILD),true);
 for(const change of [{channelId:ID},{user:{id:BOT}},{guildId:'wrong'},{memberPermissions:{has:()=>false}}])assert.equal(authorizedLounge({...i,...change},CLUB_GUILD),false);
});
test('unconfigured and protected destinations fail closed',()=>{for(const id of ['', 'bad',HOUSE_CHANNEL,HOUSE_STAFF,'1577205569993973843','1577205863754637472',VELVET_CHANNEL,'111111111111111111'])assert.throws(()=>configuredDestination(id));assert.equal(configuredDestination(ID),ID);});
test('channel identity validates exact guild ID type and name',async()=>{
 const f=fixture();const guild={id:CLUB_GUILD,channels:{fetch:async id=>id===VELVET_CHANNEL?{id,guildId:CLUB_GUILD,type:ChannelType.GuildVoice,name:'🎙️・𝗩𝗘𝗟𝗩𝗘𝗧 𝗥𝗢𝗢𝗠'}:id==='1554584516612595732'?{id,guildId:CLUB_GUILD,type:ChannelType.GuildText}:f.channel}};
 assert.equal(await validateLounge(guild,ID),f.channel);
 for(const change of [{id:OLD},{guildId:'wrong'},{name:'welcome'},{type:ChannelType.PublicThread}]){
   await assert.rejects(validateLounge({...guild,channels:{fetch:async()=>({...f.channel,...change})}},ID));
 }
});
test('approved panel serializes exact two links and native components without mentions',()=>{
 const p=buildLounge(Buffer.from('fixture')),json=p.components[0].toJSON();
 assert.equal(p.flags,MessageFlags.IsComponentsV2);assert.equal(json.accent_color,0xD4AF37);
 const links=json.components.filter(c=>c.type===1).flatMap(c=>c.components);
 assert.deepEqual(links.map(b=>b.url),DESTINATIONS.filter(d=>d.url).map(d=>d.url));assert.ok(links.every(b=>b.style===5&&!b.custom_id));assert.deepEqual(p.allowedMentions,{parse:[]});
});
test('exact Lounge fingerprint and mismatched bytes rejected',()=>{assert.equal(ARTWORK_SIZE,2389496);assert.equal(ARTWORK_SHA256,'9eab6f5f35dc6c4e019fdc3207e3f63be138391ef34df5e92cfdec693203d514');assert.equal(approvedLoungeArtwork(Buffer.alloc(ARTWORK_SIZE)),false);});
test('artwork missing wrong size or untrusted origin rejects before network',async()=>{
 const base={id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://example.com/attachments/'+ID+'/'+MSG+'/a.png'};
 for(const a of [null,{...base,size:1},base])await assert.rejects(downloadLoungeArtwork(a,()=>assert.fail('network called')));
});
test('CDN download forbids redirects and enforces size and hash',async()=>{
 const a={id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://cdn.discordapp.com/attachments/'+ID+'/'+MSG+'/a.png'};
 for(const size of [ARTWORK_SIZE,ARTWORK_SIZE+1])await assert.rejects(downloadLoungeArtwork(a,async(_,o)=>{assert.equal(o.redirect,'error');return new Response(Buffer.alloc(size));}));
});
test('installation persists intent and does not overwrite House; repeat never sends twice',async()=>{
 const f=fixture();assert.equal((await publishLounge(f.args)).created,true);assert.equal((await publishLounge(f.args)).created,false);
 assert.equal(f.sends(),1);assert.equal(f.store.get(HOUSE_KEY),f.house);assert.equal(f.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.equal(f.store.get(COLLECTION_KEY),f.collection);assert.equal(f.store.get(LOUNGE_KEY).messageId,MSG);
 assert.match(await loungeStatus(f.args),/pinned: true/);
});
test('history or permissions failure prevents first installation',async()=>{
 const f=fixture();f.channel.permissionsFor=()=>({has:()=>false});await assert.rejects(publishLounge(f.args),/permissions/);
 f.channel.permissionsFor=()=>({has:()=>true});f.channel.messages.fetch=async()=>new Map([[MSG,{...f.message,components:[{}],attachments:new Map()}]]);
 await assert.rejects(publishLounge(f.args),/Possible existing Bouncer panel/);assert.equal(f.sends(),0);assert.equal(f.store.get(LOUNGE_KEY),undefined);
});
test('storage failure before send leaves no panel',async()=>{
 const f=fixture();f.store.set=()=>{throw Error('disk');};await assert.rejects(publishLounge(f.args),/persist/);assert.equal(f.sends(),0);
});
test('failed send quarantines across actual Store reload and does not affect House',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'lounge-'));try{
 const file=join(dir,'store.json'),f=fixture(new Store(file));let calls=0;
 f.channel.send=async()=>{calls++;throw Error('secret provider error');};
 await assert.rejects(publishLounge(f.args));f.args.store=new Store(file);
 await assert.rejects(publishLounge(f.args));assert.equal(calls,1);
 assert.equal(f.args.store.get(LOUNGE_KEY).state,'pending');assert.deepEqual(f.args.store.get(HOUSE_KEY),f.house);assert.deepEqual(f.args.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.deepEqual(f.args.store.get(COLLECTION_KEY),f.collection);
 assert.equal(loungeDiagnostic(Error('secret'),f.args.store).code,'QUARANTINED');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('pin failure preserves installed record and allows only pin retry',async()=>{
 const f=fixture();f.message.pin=async()=>{throw Error('forbidden');};
 assert.equal((await publishLounge(f.args)).pinned,false);
 f.message.pin=async()=>{f.message.pinned=true;};assert.equal((await publishLounge(f.args)).pinned,true);assert.equal(f.sends(),1);
});
test('read-only status detects missing or foreign recorded message',async()=>{
 const f=fixture();await publishLounge(f.args);f.channel.messages.fetch=async()=>{throw missing();};
 await assert.rejects(loungeStatus(f.args),e=>loungeDiagnostic(e,f.store).code==='PANEL_MISSING');
 f.channel.messages.fetch=async()=>({...f.message,author:{id:OWNER}});await assert.rejects(loungeStatus(f.args),/ownership/);assert.equal(f.sends(),1);
});
test('recovery requires exact missing record and empty history; retains old record',async()=>{
 const f=fixture(),prior={state:'installed',channelId:ID,messageId:OLD};f.store.set(LOUNGE_KEY,prior);
 f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map();};
 await assert.rejects(publishLounge({...f.args,recoveryId:MSG}),/exact recorded/);
 assert.equal((await publishLounge({...f.args,recoveryId:OLD})).created,true);
 assert.deepEqual(f.store.get(LOUNGE_KEY).supersededRecord,prior);assert.equal(f.sends(),1);
});
test('recovery never treats forbidden timeout or unknown channel as absence',async()=>{
 const f=fixture(),prior={state:'installed',channelId:ID,messageId:OLD};f.store.set(LOUNGE_KEY,prior);
 for(const error of [Error('timeout'),{status:403,code:50013},{status:404,code:10003}]){
 f.channel.messages.fetch=async()=>{throw error;};await assert.rejects(publishLounge({...f.args,recoveryId:OLD}),/not be retrieved/);}
 assert.equal(f.sends(),0);assert.equal(f.store.get(LOUNGE_KEY),prior);
});
test('recovery rechecks after artwork load and refuses nonempty room',async()=>{
 const f=fixture();f.store.set(LOUNGE_KEY,{state:'installed',channelId:ID,messageId:OLD});
 f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map();};
 f.args.load=async()=>{f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map([['existing',f.message]]);};return Buffer.from('fixture');};
 await assert.rejects(publishLounge({...f.args,recoveryId:OLD}),/not empty/);assert.equal(f.sends(),0);
});
test('new commands do not remove House or existing Bouncer command',()=>{
 const opts=commands.find(c=>c.name==='bouncer').options;
 for(const n of ['house','house-recover','gate','nightshift','nightshift-status','nightshift-recover','collection','collection-status','collection-recover','lounge','lounge-status'])assert.ok(opts.some(o=>o.name===n));
 assert.deepEqual(opts.find(o=>o.name==='lounge').options.map(o=>o.name),['artwork','message-id']);assert.equal(opts.length,25);
});


test('Velvet Room must match exact guild, voice type, name and ID',async()=>{
 const f=fixture(),v={id:VELVET_CHANNEL,guildId:CLUB_GUILD,type:ChannelType.GuildVoice,name:'🎙️・𝗩𝗘𝗟𝗩𝗘𝗧 𝗥𝗢𝗢𝗠'},code={id:'1554584516612595732',guildId:CLUB_GUILD,type:ChannelType.GuildText};
 for(const change of [{id:OLD},{guildId:'wrong'},{type:ChannelType.GuildText},{name:'other'}]){
  const guild={id:CLUB_GUILD,channels:{fetch:async id=>id===VELVET_CHANNEL?{...v,...change}:id===code.id?code:f.channel}};
  await assert.rejects(validateLounge(guild,ID),/approved voice/);
 }
});
test('House Code link fails closed when wrong guild or identity',async()=>{
 const f=fixture(),v={id:VELVET_CHANNEL,guildId:CLUB_GUILD,type:ChannelType.GuildVoice,name:'Velvet Room'};
 const guild={id:CLUB_GUILD,channels:{fetch:async id=>id===VELVET_CHANNEL?v:id==='1554584516612595732'?{id,guildId:'wrong',type:ChannelType.GuildText}:f.channel}};
 await assert.rejects(validateLounge(guild,ID),/House Code destination/);
});
test('Lounge uses only approved navigation destinations and no interactive role actions',()=>{
 assert.deepEqual(DESTINATIONS.filter(d=>d.url).map(d=>d.url),['https://discord.com/channels/'+CLUB_GUILD+'/'+VELVET_CHANNEL,'https://discord.com/channels/'+CLUB_GUILD+'/1554584516612595732']);
 const p=buildLounge(Buffer.from('fixture')).components[0].toJSON();
 assert.match(JSON.stringify(p),/Good Company. Better Nights./);
 assert.match(JSON.stringify(p),/THE REGULARS/);
});

function historyMessage(id,author=OWNER,components=[],attachments=new Map()){
 return {id,channelId:ID,author:{id:author},components,attachments};
}
test('occupied Lounge first install appends only, preserves member messages and never sends twice',async()=>{
 const f=fixture(),existing=historyMessage(OLD);let scans=0;
 existing.delete=()=>assert.fail('member message deleted');existing.edit=()=>assert.fail('member message edited');
 f.channel.messages.fetch=async o=>{if(o.message)return f.message;if(o.before)return new Map();scans++;return new Map([[OLD,existing]]);};
 assert.equal((await publishLounge(f.args)).created,true);
 assert.equal(scans,2);assert.equal((await publishLounge(f.args)).created,false);assert.equal(f.sends(),1);
 assert.equal(f.store.get(HOUSE_KEY),f.house);assert.equal(f.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.equal(f.store.get(COLLECTION_KEY),f.collection);
});
test('history pagination detects an older possible Bouncer panel even after a short first page',async()=>{
 const f=fixture();
 f.channel.messages.fetch=async o=>o.before?new Map([[MSG,historyMessage(MSG,BOT,[{}])]]):new Map([[OLD,historyMessage(OLD)]]);
 await assert.rejects(publishLounge(f.args),e=>loungeDiagnostic(e,f.store).code==='EXISTING_PANEL');
 assert.equal(f.sends(),0);assert.equal(f.store.get(LOUNGE_KEY),undefined);
});
test('history detects old Bouncer artwork even without components',async()=>{
 const f=fixture();
 f.channel.messages.fetch=async()=>new Map([[OLD,historyMessage(OLD,BOT,[],new Map([['a',{name:'lounge-header.png'}]]))]]);
 await assert.rejects(publishLounge(f.args),/Possible existing Bouncer panel/);assert.equal(f.sends(),0);
});
test('first installation refuses history fetch errors, malformed results and nonprogressing pagination',async()=>{
 const f=fixture();
 for(const fetch of [async()=>{throw Error('timeout');},async()=>null,async()=>new Map([[OLD,{...historyMessage(OLD),channelId:MSG}]]),async()=>new Map([[OLD,historyMessage(OLD)]])]){
  f.channel.messages.fetch=fetch;
  await assert.rejects(publishLounge(f.args),e=>loungeDiagnostic(e,f.store).code==='HISTORY');
 }
 assert.equal(f.sends(),0);assert.equal(f.store.get(LOUNGE_KEY),undefined);
});
test('first installation rechecks for previous panels after artwork download',async()=>{
 const f=fixture();
 f.args.load=async()=>{f.channel.messages.fetch=async()=>new Map([[OLD,historyMessage(OLD,BOT,[{}])]]);return Buffer.from('fixture');};
 await assert.rejects(publishLounge(f.args),/Possible existing Bouncer panel/);
 assert.equal(f.sends(),0);assert.equal(f.store.get(LOUNGE_KEY),undefined);
});
test('bounded history review fails closed at its page limit',async()=>{
 const f=fixture();let pages=0;
 f.channel.messages.fetch=async()=>{const id=String(BigInt(OLD)-BigInt(pages++));return new Map([[id,historyMessage(id)]]);};
 await assert.rejects(verifyFirstInstallHistory(f.channel,BOT),e=>loungeDiagnostic(e,f.store).code==='HISTORY_LIMIT');
 assert.equal(pages,21);assert.equal(f.sends(),0);
});
test('ordinary Bouncer messages without panel components or approved artwork do not block first install',async()=>{
 const f=fixture();
 f.channel.messages.fetch=async o=>o.before?new Map():new Map([[OLD,historyMessage(OLD,BOT)]]);
 assert.equal((await publishLounge(f.args)).created,true);assert.equal(f.sends(),1);
});
