import { createHash } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, PermissionFlagsBits,
  SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { CLUB_GUILD } from './panel-control.js';
import { authorizedHouse, isMissingPanel } from './house-management.js';
export const authorizedTerryCheck = authorizedHouse;
export const TERRYCHECK_CHANNEL = '1554584656261681294';
export const TERRYCHECK_KEY = 'managedTerryCheckPanelV1';
export const ARTWORK_SIZE = 2369880;
export const ARTWORK_SHA256 = 'fc13405f244c94256c0ac4bfc1226e11db270bde1322ec75d2c81eb7efba1693';
export const SECTIONS = Object.freeze([
  {
    "title": "TOKEN CHECK",
    "emoji": "🔎",
    "copy": "Examine a token using its exact currency code and issuer address. Review available ledger evidence and supported liquidity data.",
    "links": [
      {
        "label": "Check a Token",
        "url": "https://www.trustline-terry.xyz/check/#token-check"
      }
    ]
  },
  {
    "title": "ACCOUNT SCAN",
    "emoji": "👛",
    "copy": "Inspect an account's trust line inventory using its public XRPL address.",
    "links": [
      {
        "label": "Scan an Account",
        "url": "https://www.trustline-terry.xyz/check/#wallet-check"
      }
    ]
  },
  {
    "title": "TRANSACTION CHECK",
    "emoji": "🧾",
    "copy": "Examine transaction details using a transaction hash, including the delivered amount when available.",
    "links": [
      {
        "label": "Check a Transaction",
        "url": "https://www.trustline-terry.xyz/check/#tx-check"
      }
    ]
  },
  {
    "title": "THE METHODOLOGY",
    "emoji": "📋",
    "copy": "Understand the evidence, its limitations and how to independently verify the results.",
    "links": [
      {
        "label": "Read Methodology 1.2",
        "url": "https://www.trustline-terry.xyz/methodology/"
      }
    ]
  },
  {
    "title": "READ-ONLY. ALWAYS.",
    "emoji": "🛡️",
    "copy": "No signing. No custody. Never share your seed, secret numbers or private keys.\n\nTerry Check is not a safety score or investment advice.",
    "links": []
  }
].map(s=>Object.freeze({...s,links:Object.freeze(s.links.map(Object.freeze))})));
class TerryCheckFailure extends Error {
  constructor(code,message){super(message);this.code=code;}
}
const stop=(code,message)=>{throw new TerryCheckFailure(code,message);};
const idOk=id=>typeof id==='string'&&/^\d{17,20}$/.test(id);
export function configuredDestination(id=TERRYCHECK_CHANNEL){
  if(id!==TERRYCHECK_CHANNEL)
    stop('DESTINATION_UNCONFIGURED','Configure the exact approved TerryCheck channel ID first.');
  return id;
}
function checkChannel(channel,id){
  if(channel?.id!==id||channel.guildId!==CLUB_GUILD||channel.type!==ChannelType.GuildText||
      channel.name?.normalize('NFKC').replace(/[^a-zA-Z]/g,'').toLowerCase()!=='terrycheck')
    stop('DESTINATION_IDENTITY','The configured destination is not the official TerryCheck text channel.');

}
export async function validateTerryCheck(guild,channelId=TERRYCHECK_CHANNEL){
  const id=configuredDestination(channelId);
  if(guild?.id!==CLUB_GUILD)stop('GUILD','Wrong guild.');
  let channel;try{channel=await guild.channels.fetch(id,{force:true});}
  catch{stop('CHANNEL_FETCH','Cannot fetch TerryCheck. Check channel access.');}
  checkChannel(channel,id);
  return channel;
}
export function approvedTerryCheckArtwork(bytes){
  return Buffer.isBuffer(bytes)&&bytes.length===ARTWORK_SIZE&&createHash('sha256').update(bytes).digest('hex')===ARTWORK_SHA256;
}
export async function downloadTerryCheckArtwork(attachment,request=fetch){
  if(!attachment)stop('ARTWORK_MISSING','Attach the approved TerryCheck PNG in the artwork option.');
  if(attachment.size!==ARTWORK_SIZE||attachment.contentType!=='image/png'||!idOk(attachment.id))
    stop('ARTWORK_METADATA','Attach the original TerryCheck PNG as a file (2,369,880 bytes).');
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
  if(!approvedTerryCheckArtwork(bytes))stop('ARTWORK_HASH','Artwork does not match the approved TerryCheck PNG.');
  return bytes;
}
export function buildTerryCheck(bytes){
  const text=content=>new TextDisplayBuilder().setContent(content);
  const separator=()=>new SeparatorBuilder().setDivider(true);
  const panel=new ContainerBuilder().setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
      .setURL('attachment://terrycheck-header.png').setDescription('The Trustline Club — Terry Check')))
    .addTextDisplayComponents(text('# Evidence Over Hype.\nThree checks. One door. Read the Ledger before trusting the story.'));
  for(const d of SECTIONS){
    panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('## '+d.emoji+' '+d.title+'\n'+d.copy));
    if(d.links.length)panel.addActionRowComponents(new ActionRowBuilder().addComponents(d.links.map(l=>new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(l.label).setURL(l.url))));
  }
  panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('*Trust the evidence, not the promises.*\n— Terry'));
  return {flags:MessageFlags.IsComponentsV2,components:[panel],files:[{attachment:bytes,name:'terrycheck-header.png'}],allowedMentions:{parse:[]}};
}
function checkOwned(message,channel,botId,expectedId){
  if(!idOk(message?.id)||(expectedId&&message.id!==expectedId)||message.channelId!==channel.id||
    message.author?.id!==botId||message.webhookId)stop('OWNERSHIP','Panel ownership or identity mismatch.');
}
function requireAccess(channel,botId,write){
  const me=channel.guild?.members?.me;const permissions=me&&channel.permissionsFor(me);
  const required=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory];
  if(write)required.push(PermissionFlagsBits.SendMessages,PermissionFlagsBits.AttachFiles);
  if(!me||me.id!==botId||!permissions?.has(required))stop('CHANNEL_PERMISSION','Bouncer lacks the required TerryCheck permissions.');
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
async function emptyHistory(channel){
  let history;try{history=await channel.messages.fetch({limit:1,cache:false});}
  catch{stop('HISTORY','Cannot inspect TerryCheck history. Nothing sent.');}
  if(history?.size!==0)stop('HISTORY','TerryCheck is not empty. Review existing messages before installing.');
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
    catch{stop('HISTORY','Cannot complete TerryCheck history review. Nothing sent.');}
    if(!history||typeof history.values!=='function'||!Number.isInteger(history.size)||history.size<0||history.size>100)
      stop('HISTORY','Invalid TerryCheck history response. Nothing sent.');
    if(history.size===0)return;
    if(page===20)stop('HISTORY_LIMIT','TerryCheck history exceeds automatic review limit. Manual review required. Nothing sent.');
    let oldest=null,count=0;
    const seen=new Set();
    for(const message of history.values()){
      count++;
      if(!idOk(message?.id)||message.channelId!==channel.id||!idOk(message.author?.id)||seen.has(message.id)||
          (before&&BigInt(message.id)>=BigInt(before)))
        stop('HISTORY','Incomplete or inconsistent TerryCheck history. Nothing sent.');
      seen.add(message.id);
      if(message.author.id===botId){
        if(!Array.isArray(message.components)||typeof message.attachments?.values!=='function')
          stop('HISTORY','Cannot classify a prior Bouncer message. Manual review required.');
        if(message.components.length>0||[...message.attachments.values()].some(a=>a.name==='terrycheck-header.png'))
          stop('EXISTING_PANEL','Possible existing Bouncer panel. Manual review required; no replacement sent.');
      }
      if(oldest===null||BigInt(message.id)<BigInt(oldest))oldest=message.id;
    }
    if(count!==history.size||oldest===null)stop('HISTORY','Incomplete TerryCheck history. Nothing sent.');
    before=oldest;
  }
  stop('HISTORY_LIMIT','TerryCheck history could not be fully reviewed. Nothing sent.');
}
async function verifyRecovery(channel,prior,id,recoveryId,botId){
  checkRecord(prior,id);
  if(!idOk(recoveryId)||prior.messageId!==recoveryId)stop('RECOVERY_ID','Recovery requires the exact recorded message ID.');
  try{await fetchRecorded(channel,prior,botId);stop('PANEL_EXISTS','Recorded message still exists. Recovery refused.');}
  catch(e){if(!(e instanceof TerryCheckFailure)||e.code!=='PANEL_MISSING')throw e;}
  await emptyHistory(channel);
}
export function terrycheckDiagnostic(error,store){
  if(store.get(TERRYCHECK_KEY)&&store.get(TERRYCHECK_KEY).state!=='installed')
    return {code:'QUARANTINED',message:'Do not resend. Manual review of the installation record is required.'};
  return error instanceof TerryCheckFailure?{code:error.code,message:error.message}:
    {code:'UNEXPECTED',message:'Unexpected failure. Inspect the installation record before retrying.'};
}
export async function terrycheckStatus({channel,channelId,store,botId}){
  const id=configuredDestination(channelId);checkChannel(channel,id);requireAccess(channel,botId,false);
  const prior=store.get(TERRYCHECK_KEY);
  if(!prior)return 'TerryCheck channel verified. No installation record.';
  checkRecord(prior,id);const message=await fetchRecorded(channel,prior,botId);
  return 'TerryCheck panel verified: '+message.url+' (message ID: '+message.id+'; pinned: '+Boolean(message.pinned)+').';
}
// All mutations run under Bouncer's existing shared panel lock. No House record writes.
export async function publishTerryCheck({channel,channelId,store,botId,actorId,nonce,attachment,recoveryId=null,load=downloadTerryCheckArtwork,revalidate=()=>validateTerryCheck(channel.guild)}){
  const id=configuredDestination(channelId);checkChannel(channel,id);
  const prior=store.get(TERRYCHECK_KEY);let message,created=false;
  if(prior&&recoveryId===null){
    requireAccess(channel,botId,false);checkRecord(prior,id);message=await fetchRecorded(channel,prior,botId);
  }else{
    requireAccess(channel,botId,true);
    if(!idOk(nonce)||!idOk(actorId))stop('IDENTITY','Invalid operation identity.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await verifyFirstInstallHistory(channel,botId);
    const bytes=await load(attachment);const payload=buildTerryCheck(bytes);
    // Serialize before recording intent so local component validation cannot quarantine an unsent panel.
    payload.components.forEach(c=>c.toJSON());
    channel=await revalidate();checkChannel(channel,id);requireAccess(channel,botId,true);
    if(store.get(TERRYCHECK_KEY)!==prior)stop('RECORD','Installation record changed.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await verifyFirstInstallHistory(channel,botId);
    channel=await revalidate();checkChannel(channel,id);requireAccess(channel,botId,true);
    const pending={channelId:id,state:'pending',actorId,nonce,artworkSha256:ARTWORK_SHA256,startedAt:new Date().toISOString(),
      ...(recoveryId!==null?{supersededRecord:prior,recoveryReason:'discord_unknown_message'}:{})};
    try{store.set(TERRYCHECK_KEY,pending);}catch{stop('PERSIST_INTENT','Could not persist intent. Nothing sent.');}
    message=await channel.send({...payload,nonce,enforceNonce:true});checkOwned(message,channel,botId);
    store.set(TERRYCHECK_KEY,{...pending,state:'installed',messageId:message.id,installedAt:new Date().toISOString()});created=true;
  }
  let pinned=Boolean(message.pinned);
  if(!pinned){try{const current=await revalidate();checkChannel(current,id);requireAccess(current,botId,false);await message.pin('Approved TerryCheck panel');pinned=true;}catch{/* owner may pin manually after verifying channel identity */}}
  return {message,created,pinned};
}
