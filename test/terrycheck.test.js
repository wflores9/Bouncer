import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ChannelType,MessageFlags,PermissionFlagsBits} from 'discord.js';
import {CLUB_GUILD} from '../src/panel-control.js';
import {HOUSE_KEY,HOUSE_STAFF,HOUSE_CHANNEL} from '../src/house-management.js';
import {LEDGER_KEY} from '../src/ledger.js';
import {PENTHOUSE_KEY} from '../src/penthouse.js';
import {LOUNGE_KEY} from '../src/lounge.js';
import {COLLECTION_KEY} from '../src/collection.js';
import {NIGHTSHIFT_KEY} from '../src/nightshift.js';
import {Store} from '../src/store.js';
import {commands} from '../src/commands.js';
import {TERRYCHECK_KEY,TERRYCHECK_CHANNEL,ARTWORK_SIZE,ARTWORK_SHA256,SECTIONS,authorizedTerryCheck,
 configuredDestination,validateTerryCheck,approvedTerryCheckArtwork,downloadTerryCheckArtwork,
 buildTerryCheck,publishTerryCheck,terrycheckStatus,terrycheckDiagnostic,verifyFirstInstallHistory} from '../src/terrycheck.js';
const ID=TERRYCHECK_CHANNEL,BOT='222222222222222222',OWNER='333333333333333333',MSG='444444444444444444',NONCE='555555555555555555',OLD='666666666666666666';
const missing=()=>Object.assign(Error('missing'),{status:404,code:10008});
function fixture(store=new Store()){
  let sends=0;const house={state:'installed',messageId:OLD,channelId:HOUSE_CHANNEL};store.set(HOUSE_KEY,house);const nightshift={state:'installed',messageId:OLD,channelId:'1577205569993973843'};store.set(NIGHTSHIFT_KEY,nightshift);const collection={state:'installed',messageId:OLD,channelId:'1577205863754637472'};store.set(COLLECTION_KEY,collection);const lounge={state:'installed',messageId:OLD,channelId:'1554566359025717322'};store.set(LOUNGE_KEY,lounge);const penthouse={state:'installed',messageId:OLD,channelId:'1569449761369624768'};store.set(PENTHOUSE_KEY,penthouse);const ledger={state:'installed',messageId:OLD,channelId:'1554585012635045908'};store.set(LEDGER_KEY,ledger);
  const message={id:MSG,channelId:ID,author:{id:BOT},pinned:false,url:'https://discord.com/channels/'+CLUB_GUILD+'/'+ID+'/'+MSG,async pin(){this.pinned=true;}};
  const channel={id:ID,guildId:CLUB_GUILD,name:'🔎・𝗧𝗘𝗥𝗥𝗬𝗖𝗛𝗘𝗖𝗞',type:ChannelType.GuildText,guild:{id:CLUB_GUILD,members:{me:{id:BOT}},roles:{everyone:{id:CLUB_GUILD}}},permissionOverwrites:{cache:new Map([[CLUB_GUILD,{deny:{has:p=>p===PermissionFlagsBits.ViewChannel}}]])},permissionsFor:role=>({has:()=>role.id!==CLUB_GUILD}),
    messages:{fetch:async opts=>opts.message?message:new Map()},
    send:async payload=>{sends++;assert.equal(store.get(TERRYCHECK_KEY).state,'pending');assert.equal(payload.enforceNonce,true);return message;}};
  const args={channel,channelId:ID,store,botId:BOT,actorId:OWNER,nonce:NONCE,load:async()=>Buffer.from('fixture'),revalidate:async()=>channel};
  return {channel,args,store,message,house,nightshift,collection,lounge,penthouse,ledger,sends:()=>sends};
}
test('TerryCheck owner-only exact guild and staff authorization',()=>{
 const i={guildId:CLUB_GUILD,channelId:HOUSE_STAFF,guild:{id:CLUB_GUILD,ownerId:OWNER},user:{id:OWNER},memberPermissions:{has:p=>p===PermissionFlagsBits.Administrator}};
 assert.equal(authorizedTerryCheck(i,CLUB_GUILD),true);
 for(const change of [{channelId:ID},{user:{id:BOT}},{guildId:'wrong'},{memberPermissions:{has:()=>false}}])assert.equal(authorizedTerryCheck({...i,...change},CLUB_GUILD),false);
});
test('unconfigured and protected destinations fail closed',()=>{for(const id of ['', 'bad',HOUSE_CHANNEL,HOUSE_STAFF,'1577205569993973843','1577205863754637472','1554566359025717322','1554566359025717323','1569449761369624768','1554585012635045908','111111111111111111'])assert.throws(()=>configuredDestination(id));assert.equal(configuredDestination(ID),ID);});
test('channel identity validates exact guild ID type and name',async()=>{
 const f=fixture();const guild={id:CLUB_GUILD,channels:{fetch:async()=>f.channel}};
 assert.equal(await validateTerryCheck(guild,ID),f.channel);
 for(const change of [{id:OLD},{guildId:'wrong'},{name:'welcome'},{type:ChannelType.PublicThread}]){
   await assert.rejects(validateTerryCheck({...guild,channels:{fetch:async()=>({...f.channel,...change})}},ID));
 }
});
test('approved investigation panel serializes four exact link buttons and native components without mentions',()=>{
 const p=buildTerryCheck(Buffer.from('fixture')),json=p.components[0].toJSON();
 assert.equal(p.flags,MessageFlags.IsComponentsV2);assert.equal(json.accent_color,0xD4AF37);
 const links=json.components.filter(c=>c.type===1).flatMap(c=>c.components);
 assert.deepEqual(links.map(b=>b.url),["https://www.trustline-terry.xyz/check/#token-check","https://www.trustline-terry.xyz/check/#wallet-check","https://www.trustline-terry.xyz/check/#tx-check","https://www.trustline-terry.xyz/methodology/"]);assert.ok(links.every(b=>b.style===5&&!b.custom_id));assert.equal(SECTIONS.length,5);assert.deepEqual(p.allowedMentions,{parse:[]});
});
test('exact TerryCheck fingerprint and mismatched bytes rejected',()=>{assert.equal(ARTWORK_SIZE,2369880);assert.equal(ARTWORK_SHA256,'fc13405f244c94256c0ac4bfc1226e11db270bde1322ec75d2c81eb7efba1693');assert.equal(approvedTerryCheckArtwork(Buffer.alloc(ARTWORK_SIZE)),false);});
test('artwork missing wrong size or untrusted origin rejects before network',async()=>{
 const base={id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://example.com/attachments/'+ID+'/'+MSG+'/a.png'};
 for(const a of [null,{...base,size:1},base])await assert.rejects(downloadTerryCheckArtwork(a,()=>assert.fail('network called')));
});
test('CDN download forbids redirects and enforces size and hash',async()=>{
 const a={id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://cdn.discordapp.com/attachments/'+ID+'/'+MSG+'/a.png'};
 for(const size of [ARTWORK_SIZE,ARTWORK_SIZE+1])await assert.rejects(downloadTerryCheckArtwork(a,async(_,o)=>{assert.equal(o.redirect,'error');return new Response(Buffer.alloc(size));}));
});
test('installation persists intent and does not overwrite House; repeat never sends twice',async()=>{
 const f=fixture();assert.equal((await publishTerryCheck(f.args)).created,true);assert.equal((await publishTerryCheck(f.args)).created,false);
 assert.equal(f.sends(),1);assert.equal(f.store.get(HOUSE_KEY),f.house);assert.equal(f.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.equal(f.store.get(COLLECTION_KEY),f.collection);assert.equal(f.store.get(LOUNGE_KEY),f.lounge);assert.equal(f.store.get(PENTHOUSE_KEY),f.penthouse);assert.equal(f.store.get(LEDGER_KEY),f.ledger);assert.equal(f.store.get(TERRYCHECK_KEY).messageId,MSG);
 assert.match(await terrycheckStatus(f.args),/pinned: true/);
});
test('history or permissions failure prevents first installation',async()=>{
 const f=fixture();f.channel.permissionsFor=()=>({has:()=>false});await assert.rejects(publishTerryCheck(f.args),/permissions/);
 f.channel.permissionsFor=role=>({has:()=>role.id!==CLUB_GUILD});f.channel.messages.fetch=async()=>new Map([[MSG,{...f.message,components:[{}],attachments:new Map()}]]);
 await assert.rejects(publishTerryCheck(f.args),/Possible existing Bouncer panel/);assert.equal(f.sends(),0);assert.equal(f.store.get(TERRYCHECK_KEY),undefined);
});
test('storage failure before send leaves no panel',async()=>{
 const f=fixture();f.store.set=()=>{throw Error('disk');};await assert.rejects(publishTerryCheck(f.args),/persist/);assert.equal(f.sends(),0);
});
test('failed send quarantines across actual Store reload and does not affect House',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'terrycheck-'));try{
 const file=join(dir,'store.json'),f=fixture(new Store(file));let calls=0;
 f.channel.send=async()=>{calls++;throw Error('secret provider error');};
 await assert.rejects(publishTerryCheck(f.args));f.args.store=new Store(file);
 await assert.rejects(publishTerryCheck(f.args));assert.equal(calls,1);
 assert.equal(f.args.store.get(TERRYCHECK_KEY).state,'pending');assert.deepEqual(f.args.store.get(HOUSE_KEY),f.house);assert.deepEqual(f.args.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.deepEqual(f.args.store.get(COLLECTION_KEY),f.collection);assert.deepEqual(f.args.store.get(LOUNGE_KEY),f.lounge);assert.deepEqual(f.args.store.get(PENTHOUSE_KEY),f.penthouse);assert.deepEqual(f.args.store.get(LEDGER_KEY),f.ledger);
 assert.equal(terrycheckDiagnostic(Error('secret'),f.args.store).code,'QUARANTINED');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('pin failure preserves installed record and allows only pin retry',async()=>{
 const f=fixture();f.message.pin=async()=>{throw Error('forbidden');};
 assert.equal((await publishTerryCheck(f.args)).pinned,false);
 f.message.pin=async()=>{f.message.pinned=true;};assert.equal((await publishTerryCheck(f.args)).pinned,true);assert.equal(f.sends(),1);
});
test('read-only status detects missing or foreign recorded message',async()=>{
 const f=fixture();await publishTerryCheck(f.args);f.channel.messages.fetch=async()=>{throw missing();};
 await assert.rejects(terrycheckStatus(f.args),e=>terrycheckDiagnostic(e,f.store).code==='PANEL_MISSING');
 f.channel.messages.fetch=async()=>({...f.message,author:{id:OWNER}});await assert.rejects(terrycheckStatus(f.args),/ownership/);assert.equal(f.sends(),1);
});
test('recovery requires exact missing record and empty history; retains old record',async()=>{
 const f=fixture(),prior={state:'installed',channelId:ID,messageId:OLD};f.store.set(TERRYCHECK_KEY,prior);
 f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map();};
 await assert.rejects(publishTerryCheck({...f.args,recoveryId:MSG}),/exact recorded/);
 assert.equal((await publishTerryCheck({...f.args,recoveryId:OLD})).created,true);
 assert.deepEqual(f.store.get(TERRYCHECK_KEY).supersededRecord,prior);assert.equal(f.sends(),1);
});
test('recovery never treats forbidden timeout or unknown channel as absence',async()=>{
 const f=fixture(),prior={state:'installed',channelId:ID,messageId:OLD};f.store.set(TERRYCHECK_KEY,prior);
 for(const error of [Error('timeout'),{status:403,code:50013},{status:404,code:10003}]){
 f.channel.messages.fetch=async()=>{throw error;};await assert.rejects(publishTerryCheck({...f.args,recoveryId:OLD}),/not be retrieved/);}
 assert.equal(f.sends(),0);assert.equal(f.store.get(TERRYCHECK_KEY),prior);
});
test('recovery rechecks after artwork load and refuses nonempty room',async()=>{
 const f=fixture();f.store.set(TERRYCHECK_KEY,{state:'installed',channelId:ID,messageId:OLD});
 f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map();};
 f.args.load=async()=>{f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map([['existing',f.message]]);};return Buffer.from('fixture');};
 await assert.rejects(publishTerryCheck({...f.args,recoveryId:OLD}),/not empty/);assert.equal(f.sends(),0);
});
test('Backroom commands preserve all existing Bouncer and Penthouse commands',()=>{
 assert.equal(commands.find(c=>c.name==='bouncer').options.length,25);
 assert.deepEqual(commands.find(c=>c.name==='penthouse').options.map(o=>o.name),['install','status','recover']);
 const group=commands.find(c=>c.name==='backroom');
 assert.equal(group.default_member_permissions,String(PermissionFlagsBits.Administrator));
 assert.deepEqual(group.options.map(o=>o.name),['ledger','ledger-status','ledger-recover','terrycheck','terrycheck-status','terrycheck-recover','builders','builders-status','builders-recover','reports','reports-status','reports-recover','reports-link','help','help-status','help-recover']);
 assert.deepEqual(group.options[3].options.map(o=>o.name),['artwork']);
 assert.deepEqual(group.options[5].options.map(o=>[o.name,o.required]),[['message-id',true],['artwork',true]]);
});
test('approved Terry Check copy and exact link labels are complete',()=>{
 const p=buildTerryCheck(Buffer.from('fixture')).components[0].toJSON(),s=JSON.stringify(p);
 for(const phrase of ['Evidence Over Hype.','TOKEN CHECK','ACCOUNT SCAN','TRANSACTION CHECK','THE METHODOLOGY','READ-ONLY. ALWAYS.','not a safety score or investment advice','Trust the evidence, not the promises.'])assert.ok(s.includes(phrase));
 assert.deepEqual(p.components.filter(c=>c.type===1).flatMap(c=>c.components).map(b=>b.label),["Check a Token","Scan an Account","Check a Transaction","Read Methodology 1.2"]);
});
test('destination drift after artwork download prevents publication',async()=>{
 const f=fixture();f.args.revalidate=async()=>({...f.channel,id:OLD});
 await assert.rejects(publishTerryCheck(f.args),e=>terrycheckDiagnostic(e,f.store).code==='DESTINATION_IDENTITY');
 assert.equal(f.sends(),0);assert.equal(f.store.get(TERRYCHECK_KEY),undefined);
});
test('destination drift immediately before publication prevents send and persistence',async()=>{
 const f=fixture();let n=0;f.args.revalidate=async()=>++n===1?f.channel:{...f.channel,guildId:'wrong'};
 await assert.rejects(publishTerryCheck(f.args),e=>terrycheckDiagnostic(e,f.store).code==='DESTINATION_IDENTITY');
 assert.equal(f.sends(),0);assert.equal(f.store.get(TERRYCHECK_KEY),undefined);
});
function historyMessage(id,author=OWNER,components=[],attachments=new Map()){
 return {id,channelId:ID,author:{id:author},components,attachments};
}
test('occupied TerryCheck first install appends only, preserves member messages and never sends twice',async()=>{
 const f=fixture(),existing=historyMessage(OLD);let scans=0;
 existing.delete=()=>assert.fail('member message deleted');existing.edit=()=>assert.fail('member message edited');
 f.channel.messages.fetch=async o=>{if(o.message)return f.message;if(o.before)return new Map();scans++;return new Map([[OLD,existing]]);};
 assert.equal((await publishTerryCheck(f.args)).created,true);
 assert.equal(scans,2);assert.equal((await publishTerryCheck(f.args)).created,false);assert.equal(f.sends(),1);
 assert.equal(f.store.get(HOUSE_KEY),f.house);assert.equal(f.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.equal(f.store.get(COLLECTION_KEY),f.collection);assert.equal(f.store.get(LOUNGE_KEY),f.lounge);assert.equal(f.store.get(PENTHOUSE_KEY),f.penthouse);assert.equal(f.store.get(LEDGER_KEY),f.ledger);
});
test('history pagination detects an older possible Bouncer panel even after a short first page',async()=>{
 const f=fixture();
 f.channel.messages.fetch=async o=>o.before?new Map([[MSG,historyMessage(MSG,BOT,[{}])]]):new Map([[OLD,historyMessage(OLD)]]);
 await assert.rejects(publishTerryCheck(f.args),e=>terrycheckDiagnostic(e,f.store).code==='EXISTING_PANEL');
 assert.equal(f.sends(),0);assert.equal(f.store.get(TERRYCHECK_KEY),undefined);
});
test('history detects old Bouncer artwork even without components',async()=>{
 const f=fixture();
 f.channel.messages.fetch=async()=>new Map([[OLD,historyMessage(OLD,BOT,[],new Map([['a',{name:'terrycheck-header.png'}]]))]]);
 await assert.rejects(publishTerryCheck(f.args),/Possible existing Bouncer panel/);assert.equal(f.sends(),0);
});
test('first installation refuses history fetch errors, malformed results and nonprogressing pagination',async()=>{
 const f=fixture();
 for(const fetch of [async()=>{throw Error('timeout');},async()=>null,async()=>new Map([[OLD,{...historyMessage(OLD),channelId:MSG}]]),async()=>new Map([[OLD,historyMessage(OLD)]])]){
  f.channel.messages.fetch=fetch;
  await assert.rejects(publishTerryCheck(f.args),e=>terrycheckDiagnostic(e,f.store).code==='HISTORY');
 }
 assert.equal(f.sends(),0);assert.equal(f.store.get(TERRYCHECK_KEY),undefined);
});
test('first installation rechecks for previous panels after artwork download',async()=>{
 const f=fixture();
 f.args.load=async()=>{f.channel.messages.fetch=async()=>new Map([[OLD,historyMessage(OLD,BOT,[{}])]]);return Buffer.from('fixture');};
 await assert.rejects(publishTerryCheck(f.args),/Possible existing Bouncer panel/);
 assert.equal(f.sends(),0);assert.equal(f.store.get(TERRYCHECK_KEY),undefined);
});
test('bounded history review fails closed at its page limit',async()=>{
 const f=fixture();let pages=0;
 f.channel.messages.fetch=async()=>{const id=String(BigInt(OLD)-BigInt(pages++));return new Map([[id,historyMessage(id)]]);};
 await assert.rejects(verifyFirstInstallHistory(f.channel,BOT),e=>terrycheckDiagnostic(e,f.store).code==='HISTORY_LIMIT');
 assert.equal(pages,21);assert.equal(f.sends(),0);
});
test('ordinary Bouncer messages without panel components or approved artwork do not block first install',async()=>{
 const f=fixture();
 f.channel.messages.fetch=async o=>o.before?new Map():new Map([[OLD,historyMessage(OLD,BOT)]]);
 assert.equal((await publishTerryCheck(f.args)).created,true);assert.equal(f.sends(),1);
});
