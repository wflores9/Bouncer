import { createHash } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, PermissionFlagsBits,
  SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { CLUB_GUILD } from './panel-control.js';
import { authorizedHouse, isMissingPanel } from './house-management.js';
export const authorizedReports = authorizedHouse;
export const REPORTS_CHANNEL = '1554585341070020668';
export const REPORTS_KEY = 'managedReportsPanelV1';
export const ARTWORK_SIZE = 2513452;
export const ARTWORK_SHA256 = '059dc59845c5b93d711772042f5d8cbc3e7fc5c17c2612463798d7b2ef376803';
export const SECTIONS = Object.freeze([
  {
    "title": "REPORT SUSPICIOUS ACTIVITY",
    "emoji": "🚨",
    "copy": "Impersonation, fraudulent links, phishing attempts, suspicious direct messages or other activity that threatens our members.",
    "links": []
  },
  {
    "title": "PRIVATE REPORTING",
    "emoji": "🎫",
    "copy": "Open a private support ticket to share your concerns with the moderation team. Avoid publicly posting sensitive information.\n\nUse the existing **Report privately** button on the **Report It Privately** Ticket Tool panel in this channel.",
    "links": []
  },
  {
    "title": "PRESERVE THE EVIDENCE",
    "emoji": "🔎",
    "copy": "Include relevant usernames, message links, screenshots and public transaction hashes when available. Redact sensitive information. Do not engage with suspicious accounts.",
    "links": []
  },
  {
    "title": "PROTECT YOUR WALLET",
    "emoji": "🛡️",
    "copy": "Never disclose your recovery phrase, private keys, secret numbers or authentication codes — even to someone claiming to be Club staff.",
    "links": [
      {
        "label": "TerryCheck",
        "url": "https://www.trustline-terry.xyz/check/"
      }
    ]
  },
  {
    "title": "DISCRETION MATTERS",
    "emoji": "🔒",
    "copy": "Report facts, not rumors. Let the moderation team investigate before drawing conclusions.",
    "links": []
  }
].map(s=>Object.freeze({...s,links:Object.freeze(s.links.map(Object.freeze))})));
class ReportsFailure extends Error {
  constructor(code,message){super(message);this.code=code;}
}
const stop=(code,message)=>{throw new ReportsFailure(code,message);};
const idOk=id=>typeof id==='string'&&/^\d{17,20}$/.test(id);
export function configuredDestination(id=REPORTS_CHANNEL){
  if(id!==REPORTS_CHANNEL)
    stop('DESTINATION_UNCONFIGURED','Configure the exact approved Reports channel ID first.');
  return id;
}
function checkChannel(channel,id){
  if(channel?.id!==id||channel.guildId!==CLUB_GUILD||channel.type!==ChannelType.GuildText||
      channel.name?.normalize('NFKC').replace(/[^a-zA-Z]/g,'').toLowerCase()!=='reports')
    stop('DESTINATION_IDENTITY','The configured destination is not the official Reports text channel.');

}
export async function validateReports(guild,channelId=REPORTS_CHANNEL){
  const id=configuredDestination(channelId);
  if(guild?.id!==CLUB_GUILD)stop('GUILD','Wrong guild.');
  let channel;try{channel=await guild.channels.fetch(id,{force:true});}
  catch{stop('CHANNEL_FETCH','Cannot fetch Reports. Check channel access.');}
  checkChannel(channel,id);
  return channel;
}
export function approvedReportsArtwork(bytes){
  return Buffer.isBuffer(bytes)&&bytes.length===ARTWORK_SIZE&&createHash('sha256').update(bytes).digest('hex')===ARTWORK_SHA256;
}
export async function downloadReportsArtwork(attachment,request=fetch){
  if(!attachment)stop('ARTWORK_MISSING','Attach the approved Reports PNG in the artwork option.');
  if(attachment.size!==ARTWORK_SIZE||attachment.contentType!=='image/png'||!idOk(attachment.id))
    stop('ARTWORK_METADATA','Attach the original Reports PNG as a file (2,513,452 bytes).');
  let u;try{u=new URL(attachment.url);}catch{stop('ARTWORK_SOURCE','Untrusted artwork source.');}
  if(u.origin!=='https://cdn.discordapp.com'||u.username||u.password||u.hash||
    !new RegExp('^/(?:attachments|ephemeral-attachments)/\\d{17,20}/'+attachment.id+'/[^/]+$').test(u.pathname))
    stop('ARTWORK_SOURCE','Untrusted artwork source.');
  let response;try{response=await request(u.href,{redirect:'error',signal:AbortSignal.timeout(15000)});}
  catch{stop('ARTWORK_FETCH','Discord artwork download failed.');}
  if(!response.ok||!response.body)stop('ARTWORK_FETCH','Artwork unavailable.');
  const reader=response.body.getReader();const chunks=[];let length=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;
    if(length>ARTWORK_SIZE)stop('ARTWORK_SIZE','Artwork exceeds approved size.');chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});}
  const bytes=Buffer.concat(chunks);
  if(!approvedReportsArtwork(bytes))stop('ARTWORK_HASH','Artwork does not match the approved Reports PNG.');
  return bytes;
}
export function buildReports(bytes){
  const text=content=>new TextDisplayBuilder().setContent(content);
  const separator=()=>new SeparatorBuilder().setDivider(true);
  const panel=new ContainerBuilder().setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
      .setURL('attachment://reports-header.png').setDescription('The Trustline Club — The Reports')))
    .addTextDisplayComponents(text('# See Something. Say Something.\nProtect the Club. Protect each other. If something doesn’t look right, bring it to our attention.'));
  for(const d of SECTIONS){
    panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('## '+d.emoji+' '+d.title+'\n'+d.copy));
    if(d.links.length)panel.addActionRowComponents(new ActionRowBuilder().addComponents(d.links.map(l=>new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(l.label).setURL(l.url))));
  }
  panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('*We look out for our own.*\n— Terry'));
  return {flags:MessageFlags.IsComponentsV2,components:[panel],files:[{attachment:bytes,name:'reports-header.png'}],allowedMentions:{parse:[]}};
}
function checkOwned(message,channel,botId,expectedId){
  if(!idOk(message?.id)||(expectedId&&message.id!==expectedId)||message.channelId!==channel.id||
    message.author?.id!==botId||message.webhookId)stop('OWNERSHIP','Panel ownership or identity mismatch.');
}
function requireAccess(channel,botId,write){
  const me=channel.guild?.members?.me;const permissions=me&&channel.permissionsFor(me);
  const required=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory];
  if(write)required.push(PermissionFlagsBits.SendMessages,PermissionFlagsBits.AttachFiles);
  if(!me||me.id!==botId||!permissions?.has(required))stop('CHANNEL_PERMISSION','Bouncer lacks the required Reports permissions.');
}
async function fetchRecorded(channel,prior,botId){
  let message;
  try{message=await channel.messages.fetch({message:prior.messageId,force:true,cache:false});}
  catch(e){if(isMissingPanel(e))stop('PANEL_MISSING','Discord confirms the recorded message is missing.');
    stop('PANEL_FETCH','Recorded message could not be retrieved. No replacement authorized.');}
  checkOwned(message,channel,botId,prior.messageId);return message;
}
function checkRecord(prior,id){
  if(!prior||prior.state!=='installed'||prior.channelId!==id||!idOk(prior.messageId))
    stop('RECORD','Recorded installation is invalid or pending. Manual review required.');
}
// First installation in an occupied social channel is append-only.
 // A bounded, complete history scan refuses ambiguous existing Bouncer panels.
 // No member content is logged, edited, deleted or persisted.
export async function verifyFirstInstallHistory(channel,botId){
  requireAccess(channel,botId,true);
  let before;
  for(let page=0;page<21;page++){
    let history;
    try{history=await channel.messages.fetch({limit:100,cache:false,...(before?{before}:{})});}
    catch{stop('HISTORY','Cannot complete Reports history review. Nothing sent.');}
    if(!history||typeof history.values!=='function'||!Number.isInteger(history.size)||history.size<0||history.size>100)
      stop('HISTORY','Invalid Reports history response. Nothing sent.');
    if(history.size===0)return;
    if(page===20)stop('HISTORY_LIMIT','Reports history exceeds automatic review limit. Manual review required. Nothing sent.');
    let oldest=null,count=0;
    const seen=new Set();
    for(const message of history.values()){
      count++;
      if(!idOk(message?.id)||message.channelId!==channel.id||!idOk(message.author?.id)||seen.has(message.id)||
          (before&&BigInt(message.id)>=BigInt(before)))
        stop('HISTORY','Incomplete or inconsistent Reports history. Nothing sent.');
      seen.add(message.id);
      if(message.author.id===botId){
        if(!Array.isArray(message.components)||typeof message.attachments?.values!=='function')
          stop('HISTORY','Cannot classify a prior Bouncer message. Manual review required.');
        if(message.components.length>0||[...message.attachments.values()].some(a=>a.name==='reports-header.png'))
          stop('EXISTING_PANEL','Possible existing Bouncer panel. Manual review required; no replacement sent.');
      }
      if(oldest===null||BigInt(message.id)<BigInt(oldest))oldest=message.id;
    }
    if(count!==history.size||oldest===null)stop('HISTORY','Incomplete Reports history. Nothing sent.');
    before=oldest;
  }
  stop('HISTORY_LIMIT','Reports history could not be fully reviewed. Nothing sent.');
}
async function verifyRecovery(channel,prior,id,recoveryId,botId){
  checkRecord(prior,id);
  if(!idOk(recoveryId)||prior.messageId!==recoveryId)stop('RECOVERY_ID','Recovery requires the exact recorded message ID.');
  try{await fetchRecorded(channel,prior,botId);stop('PANEL_EXISTS','Recorded message still exists. Recovery refused.');}
  catch(e){if(!(e instanceof ReportsFailure)||e.code!=='PANEL_MISSING')throw e;}
  await verifyFirstInstallHistory(channel,botId);
}
export function reportsDiagnostic(error,store){
  if(store.get(REPORTS_KEY)&&store.get(REPORTS_KEY).state!=='installed')
    return {code:'QUARANTINED',message:'Do not resend. Manual review of the installation record is required.'};
  return error instanceof ReportsFailure?{code:error.code,message:error.message}:
    {code:'UNEXPECTED',message:'Unexpected failure. Inspect the installation record before retrying.'};
}
export async function reportsStatus({channel,channelId,store,botId}){
  const id=configuredDestination(channelId);checkChannel(channel,id);requireAccess(channel,botId,false);
  const prior=store.get(REPORTS_KEY);
  if(!prior)return 'Reports channel verified. No installation record.';
  checkRecord(prior,id);const message=await fetchRecorded(channel,prior,botId);
  return 'Reports panel verified: '+message.url+' (message ID: '+message.id+'; pinned: '+Boolean(message.pinned)+').';
}
// All mutations run under Bouncer's existing shared panel lock. No House record writes.
export async function publishReports({channel,channelId,store,botId,actorId,nonce,attachment,recoveryId=null,load=downloadReportsArtwork,revalidate=()=>validateReports(channel.guild)}){
  const id=configuredDestination(channelId);checkChannel(channel,id);
  const prior=store.get(REPORTS_KEY);let message,created=false;
  if(prior&&recoveryId===null){
    requireAccess(channel,botId,false);checkRecord(prior,id);message=await fetchRecorded(channel,prior,botId);
  }else{
    requireAccess(channel,botId,true);
    if(!idOk(nonce)||!idOk(actorId))stop('IDENTITY','Invalid operation identity.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await verifyFirstInstallHistory(channel,botId);
    const bytes=await load(attachment);const payload=buildReports(bytes);
    // Serialize before recording intent so local component validation cannot quarantine an unsent panel.
    payload.components.forEach(c=>c.toJSON());
    channel=await revalidate();checkChannel(channel,id);requireAccess(channel,botId,true);
    if(store.get(REPORTS_KEY)!==prior)stop('RECORD','Installation record changed.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await verifyFirstInstallHistory(channel,botId);
    channel=await revalidate();checkChannel(channel,id);requireAccess(channel,botId,true);
    const pending={channelId:id,state:'pending',actorId,nonce,artworkSha256:ARTWORK_SHA256,startedAt:new Date().toISOString(),
      ...(recoveryId!==null?{supersededRecord:prior,recoveryReason:'discord_unknown_message'}:{})};
    try{store.set(REPORTS_KEY,pending);}catch{stop('PERSIST_INTENT','Could not persist intent. Nothing sent.');}
    message=await channel.send({...payload,nonce,enforceNonce:true});checkOwned(message,channel,botId);
    store.set(REPORTS_KEY,{...pending,state:'installed',messageId:message.id,installedAt:new Date().toISOString()});created=true;
  }
  let pinned=Boolean(message.pinned);
  if(!pinned){try{const current=await revalidate();checkChannel(current,id);requireAccess(current,botId,false);await message.pin('Approved Reports panel');pinned=true;}catch{/* owner may pin manually after verifying channel identity */}}
  return {message,created,pinned};
}

export const TICKET_TOOL_ID = '557628352828014614';
const REPORT_LINK_LABEL = '🚨 Report privately';
const reportLink = id => 'https://discord.com/channels/'+CLUB_GUILD+'/'+REPORTS_CHANNEL+'/'+id;
const normalized = value => String(value??'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const json = component => typeof component?.toJSON==='function'?component.toJSON():component;

function isTicketPanel(message){
  if(message.author?.id!==TICKET_TOOL_ID||message.author.bot!==true||message.webhookId)return false;
  const embeds=message.embeds??[];
  if(!Array.isArray(embeds)||!Array.isArray(message.components))return false;
  const headings=[message.content,...embeds.flatMap(e=>[e.title,e.description,...(e.fields??[]).map(x=>x.name)])];
  if(!headings.some(t=>normalized(t).includes('report it privately')))return false;
  const buttons=message.components.map(json).filter(r=>r?.type===1&&Array.isArray(r.components)).flatMap(r=>r.components);
  const matches=buttons.filter(b=>b?.type===2&&normalized(b.label)==='report privately'&&
    [1,2,3,4].includes(b.style)&&!b.disabled&&typeof b.custom_id==='string'&&b.custom_id.length>0&&!b.url);
  return matches.length===1;
}

// Scan only this verified channel; never log or persist message contents.
export async function findTicketPanel(channel,botId){
  checkChannel(channel,REPORTS_CHANNEL);requireAccess(channel,botId,false);
  let before,found;
  for(let page=0;page<21;page++){
    let history;try{history=await channel.messages.fetch({limit:100,cache:false,...(before?{before}:{})});}
    catch{stop('TICKET_HISTORY','Cannot verify the original Ticket Tool panel. Nothing edited.');}
    if(!history||typeof history.values!=='function'||!Number.isInteger(history.size)||history.size<0||history.size>100)
      stop('TICKET_HISTORY','Invalid Reports history. Nothing edited.');
    if(history.size===0){if(!found)stop('TICKET_MISSING','No unique enabled Report privately Ticket Tool panel found. Nothing edited.');return found;}
    if(page===20)stop('TICKET_HISTORY_LIMIT','Cannot complete the bounded Ticket Tool review. Nothing edited.');
    let oldest=null,count=0;const seen=new Set();
    for(const message of history.values()){
      count++;
      if(!idOk(message?.id)||message.channelId!==channel.id||!idOk(message.author?.id)||seen.has(message.id)||
        (before&&BigInt(message.id)>=BigInt(before)))stop('TICKET_HISTORY','Inconsistent Reports history. Nothing edited.');
      seen.add(message.id);
      if(isTicketPanel(message)){if(found)stop('TICKET_AMBIGUOUS','Multiple matching Ticket Tool panels. Nothing edited.');found=message;}
      if(oldest===null||BigInt(message.id)<BigInt(oldest))oldest=message.id;
    }
    if(count!==history.size||oldest===null)stop('TICKET_HISTORY','Incomplete Reports history. Nothing edited.');
    before=oldest;
  }
  stop('TICKET_HISTORY_LIMIT','Cannot complete Ticket Tool review. Nothing edited.');
}
async function recheckTicket(channel,id){
  let message;try{message=await channel.messages.fetch({message:id,force:true,cache:false});}
  catch{stop('TICKET_FETCH','Original Ticket Tool message could not be reverified. Nothing edited.');}
  if(message?.id!==id||message.channelId!==REPORTS_CHANNEL||!isTicketPanel(message))
    stop('TICKET_IDENTITY','Original reporting control changed or is disabled. Nothing edited.');
  return message;
}

// Preserve every existing component and attachment. Insert only one native link row.
export function reportsLinkComponents(message,ticketId){
  if(!idOk(ticketId)||!Array.isArray(message.components)||message.components.length!==1)
    stop('PANEL_LAYOUT','Unexpected Reports layout. Nothing edited.');
  const container=json(message.components[0]);
  if(container?.type!==17||container.accent_color!==0xD4AF37||!Array.isArray(container.components))
    stop('PANEL_LAYOUT','Expected approved Reports container. Nothing edited.');
  const children=container.components;
  const headings=children.map((x,i)=>x.type===10&&x.content?.startsWith('## 🎫 PRIVATE REPORTING\n')?i:-1).filter(i=>i>=0);
  if(headings.length!==1)stop('PANEL_LAYOUT','Private reporting section not unique. Nothing edited.');
  const at=headings[0]+1,url=reportLink(ticketId);
  const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(REPORT_LINK_LABEL).setURL(url)).toJSON();
  const existing=children.flatMap((x,i)=>x.type===1&&Array.isArray(x.components)?x.components.filter(b=>b.label===REPORT_LINK_LABEL).map(b=>({b,i,row:x})):[]);
  if(existing.length){
    if(existing.length!==1||existing[0].i!==at||existing[0].row.components.length!==1||existing[0].b.style!==ButtonStyle.Link||existing[0].b.custom_id)
      stop('PANEL_LAYOUT','Unexpected existing reporting button. Nothing edited.');
    if(existing[0].b.url===url&&!existing[0].b.disabled)return null;
    stop('PANEL_LINK_CHANGED','Existing reporting link differs. Manual review required.');
  }
  // Do not rebuild the gallery or upload a replacement image.
  return [{...container,components:[...children.slice(0,at),row,...children.slice(at)]}];
}
export async function linkReports({channel,store,botId,revalidate=()=>validateReports(channel.guild)}){
  checkChannel(channel,REPORTS_CHANNEL);requireAccess(channel,botId,true);
  const prior=store.get(REPORTS_KEY);checkRecord(prior,REPORTS_CHANNEL);
  const original=await fetchRecorded(channel,prior,botId);
  const target=await findTicketPanel(channel,botId);
  if(target.id===original.id)stop('TICKET_IDENTITY','Cannot link to the Reports panel itself.');
  channel=await revalidate();checkChannel(channel,REPORTS_CHANNEL);requireAccess(channel,botId,true);
  if(store.get(REPORTS_KEY)!==prior)stop('RECORD','Installation record changed.');
  const message=await fetchRecorded(channel,prior,botId);
  await recheckTicket(channel,target.id);
  const components=reportsLinkComponents(message,target.id);
  if(!components)return {message,changed:false,ticketUrl:reportLink(target.id)};
  let edited;
  try{edited=await message.edit({components,allowedMentions:{parse:[]}});}
  catch{stop('PANEL_EDIT','Reports edit was not confirmed. Run reports-link again to verify before retrying.');}
  checkOwned(edited,channel,botId,prior.messageId);
  if(reportsLinkComponents(edited,target.id)!==null)stop('PANEL_EDIT','Reports link not confirmed after edit. Verify manually.');
  return {message:edited,changed:true,ticketUrl:reportLink(target.id)};
}
