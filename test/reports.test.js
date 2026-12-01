import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ChannelType,MessageFlags,PermissionFlagsBits} from 'discord.js';
import {CLUB_GUILD} from '../src/panel-control.js';
import {HOUSE_KEY,HOUSE_STAFF,HOUSE_CHANNEL} from '../src/house-management.js';
import {BUILDERS_KEY} from '../src/builders.js';
import {TERRYCHECK_KEY} from '../src/terrycheck.js';
import {LEDGER_KEY} from '../src/ledger.js';
import {PENTHOUSE_KEY} from '../src/penthouse.js';
import {LOUNGE_KEY} from '../src/lounge.js';
import {COLLECTION_KEY} from '../src/collection.js';
import {NIGHTSHIFT_KEY} from '../src/nightshift.js';
import {Store} from '../src/store.js';
import {commands} from '../src/commands.js';
import {REPORTS_KEY,REPORTS_CHANNEL,ARTWORK_SIZE,ARTWORK_SHA256,SECTIONS,authorizedReports,
 configuredDestination,validateReports,approvedReportsArtwork,downloadReportsArtwork,
 buildReports,publishReports,reportsStatus,reportsDiagnostic,verifyFirstInstallHistory,TICKET_TOOL_ID,findTicketPanel,reportsLinkComponents,linkReports} from '../src/reports.js';
const ID=REPORTS_CHANNEL,BOT='222222222222222222',OWNER='333333333333333333',MSG='444444444444444444',NONCE='555555555555555555',OLD='666666666666666666';
const missing=()=>Object.assign(Error('missing'),{status:404,code:10008});
function fixture(store=new Store()){
  let sends=0;const house={state:'installed',messageId:OLD,channelId:HOUSE_CHANNEL};store.set(HOUSE_KEY,house);const nightshift={state:'installed',messageId:OLD,channelId:'1577205569993973843'};store.set(NIGHTSHIFT_KEY,nightshift);const collection={state:'installed',messageId:OLD,channelId:'1577205863754637472'};store.set(COLLECTION_KEY,collection);const lounge={state:'installed',messageId:OLD,channelId:'1554566359025717322'};store.set(LOUNGE_KEY,lounge);const penthouse={state:'installed',messageId:OLD,channelId:'1569449761369624768'};store.set(PENTHOUSE_KEY,penthouse);const ledger={state:'installed',messageId:OLD,channelId:'1554585012635045908'};store.set(LEDGER_KEY,ledger);const terrycheck={state:'installed',messageId:OLD,channelId:'1554584656261681294'};store.set(TERRYCHECK_KEY,terrycheck);const builders={state:'installed',messageId:OLD,channelId:'1554584877037260902'};store.set(BUILDERS_KEY,builders);
  const message={id:MSG,channelId:ID,author:{id:BOT},pinned:false,url:'https://discord.com/channels/'+CLUB_GUILD+'/'+ID+'/'+MSG,async pin(){this.pinned=true;}};
  const channel={id:ID,guildId:CLUB_GUILD,name:'🚨・𝗥𝗘𝗣𝗢𝗥𝗧𝗦',type:ChannelType.GuildText,guild:{id:CLUB_GUILD,members:{me:{id:BOT}},roles:{everyone:{id:CLUB_GUILD}}},permissionOverwrites:{cache:new Map([[CLUB_GUILD,{deny:{has:p=>p===PermissionFlagsBits.ViewChannel}}]])},permissionsFor:role=>({has:()=>role.id!==CLUB_GUILD}),
    messages:{fetch:async opts=>opts.message?message:new Map()},
    send:async payload=>{sends++;assert.equal(store.get(REPORTS_KEY).state,'pending');assert.equal(payload.enforceNonce,true);return message;}};
  const args={channel,channelId:ID,store,botId:BOT,actorId:OWNER,nonce:NONCE,load:async()=>Buffer.from('fixture'),revalidate:async()=>channel};
  return {channel,args,store,message,house,nightshift,collection,lounge,penthouse,ledger,terrycheck,builders,sends:()=>sends};
}
test('Reports owner-only exact guild and staff authorization',()=>{
 const i={guildId:CLUB_GUILD,channelId:HOUSE_STAFF,guild:{id:CLUB_GUILD,ownerId:OWNER},user:{id:OWNER},memberPermissions:{has:p=>p===PermissionFlagsBits.Administrator}};
 assert.equal(authorizedReports(i,CLUB_GUILD),true);
 for(const change of [{channelId:ID},{user:{id:BOT}},{guildId:'wrong'},{memberPermissions:{has:()=>false}}])assert.equal(authorizedReports({...i,...change},CLUB_GUILD),false);
});
test('unconfigured and protected destinations fail closed',()=>{for(const id of ['', 'bad',HOUSE_CHANNEL,HOUSE_STAFF,'1577205569993973843','1577205863754637472','1554566359025717322','1554566359025717323','1569449761369624768','1554585012635045908','1554584656261681294','1554584877037260902','111111111111111111'])assert.throws(()=>configuredDestination(id));assert.equal(configuredDestination(ID),ID);});
test('channel identity validates exact guild ID type and name',async()=>{
 const f=fixture();const guild={id:CLUB_GUILD,channels:{fetch:async()=>f.channel}};
 assert.equal(await validateReports(guild,ID),f.channel);
 for(const change of [{id:OLD},{guildId:'wrong'},{name:'welcome'},{type:ChannelType.PublicThread}]){
   await assert.rejects(validateReports({...guild,channels:{fetch:async()=>({...f.channel,...change})}},ID));
 }
});
test('approved reporting panel serializes one exact evidence link button and native components without mentions',()=>{
 const p=buildReports(Buffer.from('fixture')),json=p.components[0].toJSON();
 assert.equal(p.flags,MessageFlags.IsComponentsV2);assert.equal(json.accent_color,0xD4AF37);
 const links=json.components.filter(c=>c.type===1).flatMap(c=>c.components);
 assert.deepEqual(links.map(b=>b.url),["https://www.trustline-terry.xyz/check/"]);assert.ok(links.every(b=>b.style===5&&!b.custom_id));assert.equal(SECTIONS.length,5);assert.deepEqual(p.allowedMentions,{parse:[]});
});
test('exact Reports fingerprint and mismatched bytes rejected',()=>{assert.equal(ARTWORK_SIZE,2513452);assert.equal(ARTWORK_SHA256,'059dc59845c5b93d711772042f5d8cbc3e7fc5c17c2612463798d7b2ef376803');assert.equal(approvedReportsArtwork(Buffer.alloc(ARTWORK_SIZE)),false);});
test('artwork missing wrong size or untrusted origin rejects before network',async()=>{
 const base={id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://example.com/attachments/'+ID+'/'+MSG+'/a.png'};
 for(const a of [null,{...base,size:1},base])await assert.rejects(downloadReportsArtwork(a,()=>assert.fail('network called')));
});
test('CDN download forbids redirects and enforces size and hash',async()=>{
 const a={id:MSG,size:ARTWORK_SIZE,contentType:'image/png',url:'https://cdn.discordapp.com/attachments/'+ID+'/'+MSG+'/a.png'};
 for(const size of [ARTWORK_SIZE,ARTWORK_SIZE+1])await assert.rejects(downloadReportsArtwork(a,async(_,o)=>{assert.equal(o.redirect,'error');return new Response(Buffer.alloc(size));}));
});
test('installation persists intent and does not overwrite House; repeat never sends twice',async()=>{
 const f=fixture();assert.equal((await publishReports(f.args)).created,true);assert.equal((await publishReports(f.args)).created,false);
 assert.equal(f.sends(),1);assert.equal(f.store.get(HOUSE_KEY),f.house);assert.equal(f.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.equal(f.store.get(COLLECTION_KEY),f.collection);assert.equal(f.store.get(LOUNGE_KEY),f.lounge);assert.equal(f.store.get(PENTHOUSE_KEY),f.penthouse);assert.equal(f.store.get(LEDGER_KEY),f.ledger);assert.equal(f.store.get(TERRYCHECK_KEY),f.terrycheck);assert.equal(f.store.get(BUILDERS_KEY),f.builders);assert.equal(f.store.get(REPORTS_KEY).messageId,MSG);
 assert.match(await reportsStatus(f.args),/pinned: true/);
});
test('history or permissions failure prevents first installation',async()=>{
 const f=fixture();f.channel.permissionsFor=()=>({has:()=>false});await assert.rejects(publishReports(f.args),/permissions/);
 f.channel.permissionsFor=role=>({has:()=>role.id!==CLUB_GUILD});f.channel.messages.fetch=async()=>new Map([[MSG,{...f.message,components:[{}],attachments:new Map()}]]);
 await assert.rejects(publishReports(f.args),/Possible existing Bouncer panel/);assert.equal(f.sends(),0);assert.equal(f.store.get(REPORTS_KEY),undefined);
});
test('storage failure before send leaves no panel',async()=>{
 const f=fixture();f.store.set=()=>{throw Error('disk');};await assert.rejects(publishReports(f.args),/persist/);assert.equal(f.sends(),0);
});
test('failed send quarantines across actual Store reload and does not affect House',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'reports-'));try{
 const file=join(dir,'store.json'),f=fixture(new Store(file));let calls=0;
 f.channel.send=async()=>{calls++;throw Error('secret provider error');};
 await assert.rejects(publishReports(f.args));f.args.store=new Store(file);
 await assert.rejects(publishReports(f.args));assert.equal(calls,1);
 assert.equal(f.args.store.get(REPORTS_KEY).state,'pending');assert.deepEqual(f.args.store.get(HOUSE_KEY),f.house);assert.deepEqual(f.args.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.deepEqual(f.args.store.get(COLLECTION_KEY),f.collection);assert.deepEqual(f.args.store.get(LOUNGE_KEY),f.lounge);assert.deepEqual(f.args.store.get(PENTHOUSE_KEY),f.penthouse);assert.deepEqual(f.args.store.get(LEDGER_KEY),f.ledger);assert.deepEqual(f.args.store.get(TERRYCHECK_KEY),f.terrycheck);assert.deepEqual(f.args.store.get(BUILDERS_KEY),f.builders);
 assert.equal(reportsDiagnostic(Error('secret'),f.args.store).code,'QUARANTINED');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('pin failure preserves installed record and allows only pin retry',async()=>{
 const f=fixture();f.message.pin=async()=>{throw Error('forbidden');};
 assert.equal((await publishReports(f.args)).pinned,false);
 f.message.pin=async()=>{f.message.pinned=true;};assert.equal((await publishReports(f.args)).pinned,true);assert.equal(f.sends(),1);
});
test('read-only status detects missing or foreign recorded message',async()=>{
 const f=fixture();await publishReports(f.args);f.channel.messages.fetch=async()=>{throw missing();};
 await assert.rejects(reportsStatus(f.args),e=>reportsDiagnostic(e,f.store).code==='PANEL_MISSING');
 f.channel.messages.fetch=async()=>({...f.message,author:{id:OWNER}});await assert.rejects(reportsStatus(f.args),/ownership/);assert.equal(f.sends(),1);
});
test('recovery requires exact missing record and complete duplicate scan; retains old record',async()=>{
 const f=fixture(),prior={state:'installed',channelId:ID,messageId:OLD};f.store.set(REPORTS_KEY,prior);
 f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map();};
 await assert.rejects(publishReports({...f.args,recoveryId:MSG}),/exact recorded/);
 assert.equal((await publishReports({...f.args,recoveryId:OLD})).created,true);
 assert.deepEqual(f.store.get(REPORTS_KEY).supersededRecord,prior);assert.equal(f.sends(),1);
});
test('recovery never treats forbidden timeout or unknown channel as absence',async()=>{
 const f=fixture(),prior={state:'installed',channelId:ID,messageId:OLD};f.store.set(REPORTS_KEY,prior);
 for(const error of [Error('timeout'),{status:403,code:50013},{status:404,code:10003}]){
 f.channel.messages.fetch=async()=>{throw error;};await assert.rejects(publishReports({...f.args,recoveryId:OLD}),/not be retrieved/);}
 assert.equal(f.sends(),0);assert.equal(f.store.get(REPORTS_KEY),prior);
});
test('recovery rechecks after artwork load and refuses a possible duplicate Bouncer panel',async()=>{
 const f=fixture();f.store.set(REPORTS_KEY,{state:'installed',channelId:ID,messageId:OLD});
 f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map();};
 f.args.load=async()=>{f.channel.messages.fetch=async o=>{if(o.message)throw missing();return new Map([[MSG,{...f.message,components:[{}],attachments:new Map()}]]);};return Buffer.from('fixture');};
 await assert.rejects(publishReports({...f.args,recoveryId:OLD}),/Possible existing Bouncer panel/);assert.equal(f.sends(),0);
});
test('Backroom commands preserve all existing Bouncer and Penthouse commands',()=>{
 assert.equal(commands.find(c=>c.name==='bouncer').options.length,25);
 assert.deepEqual(commands.find(c=>c.name==='penthouse').options.map(o=>o.name),['install','status','recover']);
 const group=commands.find(c=>c.name==='backroom');
 assert.equal(group.default_member_permissions,String(PermissionFlagsBits.Administrator));
 assert.deepEqual(group.options.map(o=>o.name),['ledger','ledger-status','ledger-recover','terrycheck','terrycheck-status','terrycheck-recover','builders','builders-status','builders-recover','reports','reports-status','reports-recover','reports-link','help','help-status','help-recover']);
 assert.deepEqual(group.options[9].options.map(o=>o.name),['artwork']);
 assert.deepEqual(group.options[11].options.map(o=>[o.name,o.required]),[['message-id',true],['artwork',true]]);
});
test('approved Reports copy and exact link labels are complete',()=>{
 const p=buildReports(Buffer.from('fixture')).components[0].toJSON(),s=JSON.stringify(p);
 for(const phrase of ['See Something. Say Something.','REPORT SUSPICIOUS ACTIVITY','PRIVATE REPORTING','Report privately','Report It Privately','PRESERVE THE EVIDENCE','PROTECT YOUR WALLET','DISCRETION MATTERS','We look out for our own.'])assert.ok(s.includes(phrase));
 assert.deepEqual(p.components.filter(c=>c.type===1).flatMap(c=>c.components).map(b=>b.label),["TerryCheck"]);
});
test('destination drift after artwork download prevents publication',async()=>{
 const f=fixture();f.args.revalidate=async()=>({...f.channel,id:OLD});
 await assert.rejects(publishReports(f.args),e=>reportsDiagnostic(e,f.store).code==='DESTINATION_IDENTITY');
 assert.equal(f.sends(),0);assert.equal(f.store.get(REPORTS_KEY),undefined);
});
test('destination drift immediately before publication prevents send and persistence',async()=>{
 const f=fixture();let n=0;f.args.revalidate=async()=>++n===1?f.channel:{...f.channel,guildId:'wrong'};
 await assert.rejects(publishReports(f.args),e=>reportsDiagnostic(e,f.store).code==='DESTINATION_IDENTITY');
 assert.equal(f.sends(),0);assert.equal(f.store.get(REPORTS_KEY),undefined);
});
function historyMessage(id,author=OWNER,components=[],attachments=new Map()){
 return {id,channelId:ID,author:{id:author},components,attachments};
}
test('occupied Reports first install appends only, preserves member messages and never sends twice',async()=>{
 const f=fixture(),existing=historyMessage(OLD);let scans=0;
 existing.delete=()=>assert.fail('member message deleted');existing.edit=()=>assert.fail('member message edited');
 f.channel.messages.fetch=async o=>{if(o.message)return f.message;if(o.before)return new Map();scans++;return new Map([[OLD,existing]]);};
 assert.equal((await publishReports(f.args)).created,true);
 assert.equal(scans,2);assert.equal((await publishReports(f.args)).created,false);assert.equal(f.sends(),1);
 assert.equal(f.store.get(HOUSE_KEY),f.house);assert.equal(f.store.get(NIGHTSHIFT_KEY),f.nightshift);assert.equal(f.store.get(COLLECTION_KEY),f.collection);assert.equal(f.store.get(LOUNGE_KEY),f.lounge);assert.equal(f.store.get(PENTHOUSE_KEY),f.penthouse);assert.equal(f.store.get(LEDGER_KEY),f.ledger);assert.equal(f.store.get(TERRYCHECK_KEY),f.terrycheck);assert.equal(f.store.get(BUILDERS_KEY),f.builders);
});
test('history pagination detects an older possible Bouncer panel even after a short first page',async()=>{
 const f=fixture();
 f.channel.messages.fetch=async o=>o.before?new Map([[MSG,historyMessage(MSG,BOT,[{}])]]):new Map([[OLD,historyMessage(OLD)]]);
 await assert.rejects(publishReports(f.args),e=>reportsDiagnostic(e,f.store).code==='EXISTING_PANEL');
 assert.equal(f.sends(),0);assert.equal(f.store.get(REPORTS_KEY),undefined);
});
test('history detects old Bouncer artwork even without components',async()=>{
 const f=fixture();
 f.channel.messages.fetch=async()=>new Map([[OLD,historyMessage(OLD,BOT,[],new Map([['a',{name:'reports-header.png'}]]))]]);
 await assert.rejects(publishReports(f.args),/Possible existing Bouncer panel/);assert.equal(f.sends(),0);
});
test('first installation refuses history fetch errors, malformed results and nonprogressing pagination',async()=>{
 const f=fixture();
 for(const fetch of [async()=>{throw Error('timeout');},async()=>null,async()=>new Map([[OLD,{...historyMessage(OLD),channelId:MSG}]]),async()=>new Map([[OLD,historyMessage(OLD)]])]){
  f.channel.messages.fetch=fetch;
  await assert.rejects(publishReports(f.args),e=>reportsDiagnostic(e,f.store).code==='HISTORY');
 }
 assert.equal(f.sends(),0);assert.equal(f.store.get(REPORTS_KEY),undefined);
});
test('first installation rechecks for previous panels after artwork download',async()=>{
 const f=fixture();
 f.args.load=async()=>{f.channel.messages.fetch=async()=>new Map([[OLD,historyMessage(OLD,BOT,[{}])]]);return Buffer.from('fixture');};
 await assert.rejects(publishReports(f.args),/Possible existing Bouncer panel/);
 assert.equal(f.sends(),0);assert.equal(f.store.get(REPORTS_KEY),undefined);
});
test('bounded history review fails closed at its page limit',async()=>{
 const f=fixture();let pages=0;
 f.channel.messages.fetch=async()=>{const id=String(BigInt(OLD)-BigInt(pages++));return new Map([[id,historyMessage(id)]]);};
 await assert.rejects(verifyFirstInstallHistory(f.channel,BOT),e=>reportsDiagnostic(e,f.store).code==='HISTORY_LIMIT');
 assert.equal(pages,21);assert.equal(f.sends(),0);
});
test('ordinary Bouncer messages without panel components or approved artwork do not block first install',async()=>{
 const f=fixture();
 f.channel.messages.fetch=async o=>o.before?new Map():new Map([[OLD,historyMessage(OLD,BOT)]]);
 assert.equal((await publishReports(f.args)).created,true);assert.equal(f.sends(),1);
});

test('existing Ticket Tool panel and pinned guidance survive installation and recovery untouched',async()=>{
 const f=fixture();const ticket=historyMessage(OLD,'777777777777777777',[{components:[{label:'Report privately',customId:'ticket-tool-fixture'}]}]);ticket.pinned=true;ticket.edit=ticket.delete=ticket.unpin=()=>assert.fail('existing reporting control modified');
 const guidance=historyMessage('555555555555555555');guidance.pinned=true;guidance.edit=guidance.delete=guidance.unpin=()=>assert.fail('existing guidance modified');
 f.channel.messages.fetch=async o=>o.message?f.message:o.before?new Map():new Map([[OLD,ticket],[guidance.id,guidance]]);
 assert.equal((await publishReports(f.args)).created,true);assert.equal(f.sends(),1);assert.equal(ticket.pinned,true);assert.equal(guidance.pinned,true);
 const prior={state:'installed',channelId:ID,messageId:'888888888888888888'};f.store.set(REPORTS_KEY,prior);
 f.channel.messages.fetch=async o=>{if(o.message)throw missing();return o.before?new Map():new Map([[OLD,ticket],[guidance.id,guidance]]);};
 assert.equal((await publishReports({...f.args,recoveryId:prior.messageId})).created,true);assert.equal(f.sends(),2);assert.equal(ticket.pinned,true);assert.equal(guidance.pinned,true);assert.deepEqual(f.store.get(REPORTS_KEY).supersededRecord,prior);
});

const TICKET='888888888888888888';
const url='https://discord.com/channels/'+CLUB_GUILD+'/'+ID+'/'+TICKET;
function linkFixture(){
 const f=fixture(),prior={state:'installed',channelId:ID,messageId:MSG,artworkSha256:ARTWORK_SHA256};
 f.store.set(REPORTS_KEY,prior);
 let edits=0;
 const ticket={id:TICKET,channelId:ID,author:{id:TICKET_TOOL_ID,bot:true},embeds:[{description:'🚨 **REPORT IT PRIVATELY**'}],components:[{type:1,components:[{type:2,style:4,label:'Report privately',custom_id:'ticket_fixture'}]}]};
 ticket.edit=ticket.delete=()=>assert.fail('Ticket Tool mutated');
 f.message.components=buildReports(Buffer.from('fixture')).components.map(c=>c.toJSON());
 f.message.pinned=true;
 f.message.edit=async payload=>{edits++;assert.deepEqual(Object.keys(payload).sort(),['allowedMentions','components']);f.message.components=payload.components;return f.message;};
 f.channel.messages.fetch=async o=>o.message?(o.message===MSG?f.message:ticket):o.before?new Map():new Map([[TICKET,ticket],[MSG,f.message]]);
 return {...f,prior,ticket,edits:()=>edits};
}
test('link command is appended with no arguments',()=>{
 const c=commands.find(c=>c.name==='backroom').options.find(o=>o.name==='reports-link');assert.equal(c.name,'reports-link');assert.equal(c.options?.length??0,0);
});
test('link inserts only one native jump button in private reporting; preserves gallery and all original components',()=>{
 const f=linkFixture(),before=f.message.components[0];
 const next=reportsLinkComponents(f.message,TICKET)[0];
 const idx=before.components.findIndex(c=>c.type===10&&c.content.startsWith('## 🎫 PRIVATE REPORTING'))+1;
 assert.deepEqual(next.components.slice(0,idx),before.components.slice(0,idx));
 assert.deepEqual(next.components.slice(idx+1),before.components.slice(idx));
 assert.equal(next.components[idx].components[0].url,url);
 assert.equal(next.components[idx].components[0].style,5);
 assert.equal(next.components[idx].components[0].label,'🚨 Report privately');
 assert.equal(next.components[idx].components[0].custom_id,undefined);
 assert.equal(reportsLinkComponents({components:[next]},TICKET),null);
});
test('link updates same installed message, is idempotent, and preserves store and pin',async()=>{
 const f=linkFixture();assert.equal((await linkReports(f.args)).changed,true);assert.equal((await linkReports(f.args)).changed,false);
 assert.equal(f.edits(),1);assert.equal(f.sends(),0);assert.equal(f.message.pinned,true);assert.equal(f.store.get(REPORTS_KEY),f.prior);assert.equal(f.store.get(BUILDERS_KEY),f.builders);
});
test('no enabled authentic Ticket Tool panel means no edit',async()=>{
 for(const mutate of [t=>{t.author.id=OWNER;},t=>{t.author.bot=false;},t=>{t.webhookId=OLD;},t=>{t.embeds=[];},t=>{t.components[0].components[0].disabled=true;},t=>{t.components[0].components[0].custom_id=undefined;},t=>{t.components[0].components[0].style=5;}]){
  const f=linkFixture();mutate(f.ticket);await assert.rejects(linkReports(f.args),e=>reportsDiagnostic(e,f.store).code==='TICKET_MISSING');assert.equal(f.edits(),0);
 }
});
test('ambiguous Ticket Tool matches stop without editing',async()=>{
 const f=linkFixture();const other={...f.ticket,id:OLD};f.channel.messages.fetch=async o=>o.message?f.message:o.before?new Map():new Map([[TICKET,f.ticket],[OLD,other]]);
 await assert.rejects(linkReports(f.args),e=>reportsDiagnostic(e,f.store).code==='TICKET_AMBIGUOUS');assert.equal(f.edits(),0);
});
test('target disappearing or becoming disabled before edit is rejected',async()=>{
 const f=linkFixture();f.args.revalidate=async()=>{f.ticket.components[0].components[0].disabled=true;return f.channel;};
 await assert.rejects(linkReports(f.args),e=>reportsDiagnostic(e,f.store).code==='TICKET_IDENTITY');assert.equal(f.edits(),0);
});
test('missing install record, foreign panel, invalid layout and destination drift block edit',async()=>{
 for(const mutate of [f=>f.store.set(REPORTS_KEY,undefined),f=>{f.message.author.id=OWNER;},f=>{f.message.components=[];},f=>{f.args.revalidate=async()=>({...f.channel,id:OLD});}]){
  const f=linkFixture();mutate(f);await assert.rejects(linkReports(f.args));assert.equal(f.edits(),0);
 }
});
test('existing mismatched link is never silently overwritten',()=>{
 const f=linkFixture();f.message.components=reportsLinkComponents(f.message,TICKET);assert.throws(()=>reportsLinkComponents(f.message,OLD),/Manual review/);
});
test('Ticket Tool scan fails closed on pagination drift and read errors',async()=>{
 for(const read of [async()=>{throw Error('unavailable');},async()=>null,async()=>new Map([[OLD,{id:OLD,channelId:ID,author:{id:OWNER}}]])]){
  const f=linkFixture();f.channel.messages.fetch=read;await assert.rejects(findTicketPanel(f.channel,BOT));
 }
});
