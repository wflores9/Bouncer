import { createHash } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, PermissionFlagsBits,
  SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { CLUB_GUILD } from './panel-control.js';
import { authorizedHouse, isMissingPanel } from './house-management.js';
export const authorizedBuilders = authorizedHouse;
export const BUILDERS_CHANNEL = '1554584877037260902';
export const BUILDERS_KEY = 'managedBuildersPanelV1';
export const ARTWORK_SIZE = 2226768;
export const ARTWORK_SHA256 = '687266c898ab68d34f67b876c94f688da0822696b22d69dbfa1486da1de683c8';
export const SECTIONS = Object.freeze([
  {
    "title": "DEVELOPER RESOURCES",
    "emoji": "💻",
    "copy": "Explore official XRP Ledger documentation, step-by-step tutorials and client libraries.",
    "links": [
      {
        "label": "Developer Portal",
        "url": "https://xrpl.org/develop"
      },
      {
        "label": "XRPL Tutorials",
        "url": "https://xrpl.org/docs/tutorials"
      },
      {
        "label": "Client Libraries",
        "url": "https://xrpl.org/docs/references/client-libraries"
      }
    ]
  },
  {
    "title": "THE WORKSHOP",
    "emoji": "⚙️",
    "copy": "Develop your understanding through six learning paths, practical exercises and read-only ledger evidence on Devnet and Testnet.",
    "links": [
      {
        "label": "Enter the Backroom Lab",
        "url": "https://www.trustline-terry.xyz/backroom/"
      }
    ]
  },
  {
    "title": "THE WORKBENCH",
    "emoji": "🛠️",
    "copy": "Share projects, discuss technical challenges, exchange feedback and collaborate with fellow builders.",
    "links": []
  },
  {
    "title": "OPEN SOURCE",
    "emoji": "🌐",
    "copy": "Explore the XRP Ledger source code and learn how to contribute code, documentation and improvements.",
    "links": [
      {
        "label": "Contribute Code",
        "url": "https://xrpl.org/resources/contribute-code"
      },
      {
        "label": "Contribute Documentation",
        "url": "https://xrpl.org/resources/contribute-documentation"
      }
    ]
  },
  {
    "title": "BUILD RESPONSIBLY",
    "emoji": "🔒",
    "copy": "Use test networks for experiments. Never publish credentials, wallet secrets or API keys.",
    "links": []
  }
].map(s=>Object.freeze({...s,links:Object.freeze(s.links.map(Object.freeze))})));
class BuildersFailure extends Error {
  constructor(code,message){super(message);this.code=code;}
}
const stop=(code,message)=>{throw new BuildersFailure(code,message);};
const idOk=id=>typeof id==='string'&&/^\d{17,20}$/.test(id);
export function configuredDestination(id=BUILDERS_CHANNEL){
  if(id!==BUILDERS_CHANNEL)
    stop('DESTINATION_UNCONFIGURED','Configure the exact approved Builders channel ID first.');
  return id;
}
function checkChannel(channel,id){
  if(channel?.id!==id||channel.guildId!==CLUB_GUILD||channel.type!==ChannelType.GuildText||
      channel.name?.normalize('NFKC').replace(/[^a-zA-Z]/g,'').toLowerCase()!=='builders')
    stop('DESTINATION_IDENTITY','The configured destination is not the official Builders text channel.');

}
export async function validateBuilders(guild,channelId=BUILDERS_CHANNEL){
  const id=configuredDestination(channelId);
  if(guild?.id!==CLUB_GUILD)stop('GUILD','Wrong guild.');
  let channel;try{channel=await guild.channels.fetch(id,{force:true});}
  catch{stop('CHANNEL_FETCH','Cannot fetch Builders. Check channel access.');}
  checkChannel(channel,id);
  return channel;
}
export function approvedBuildersArtwork(bytes){
  return Buffer.isBuffer(bytes)&&bytes.length===ARTWORK_SIZE&&createHash('sha256').update(bytes).digest('hex')===ARTWORK_SHA256;
}
export async function downloadBuildersArtwork(attachment,request=fetch){
  if(!attachment)stop('ARTWORK_MISSING','Attach the approved Builders PNG in the artwork option.');
  if(attachment.size!==ARTWORK_SIZE||attachment.contentType!=='image/png'||!idOk(attachment.id))
    stop('ARTWORK_METADATA','Attach the original Builders PNG as a file (2,226,768 bytes).');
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
  if(!approvedBuildersArtwork(bytes))stop('ARTWORK_HASH','Artwork does not match the approved Builders PNG.');
  return bytes;
}
export function buildBuilders(bytes){
  const text=content=>new TextDisplayBuilder().setContent(content);
  const separator=()=>new SeparatorBuilder().setDivider(true);
  const panel=new ContainerBuilder().setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
      .setURL('attachment://builders-header.png').setDescription('The Trustline Club — The Builders')))
    .addTextDisplayComponents(text('# Less Hype. More Building.\nFor developers, creators and curious minds. Bring your ideas. Put them to work.'));
  for(const d of SECTIONS){
    panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('## '+d.emoji+' '+d.title+'\n'+d.copy));
    if(d.links.length)panel.addActionRowComponents(new ActionRowBuilder().addComponents(d.links.map(l=>new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(l.label).setURL(l.url))));
  }
  panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('*Great ideas mean nothing until you build them.*\n— Terry'));
  return {flags:MessageFlags.IsComponentsV2,components:[panel],files:[{attachment:bytes,name:'builders-header.png'}],allowedMentions:{parse:[]}};
}
function checkOwned(message,channel,botId,expectedId){
  if(!idOk(message?.id)||(expectedId&&message.id!==expectedId)||message.channelId!==channel.id||
    message.author?.id!==botId||message.webhookId)stop('OWNERSHIP','Panel ownership or identity mismatch.');
}
function requireAccess(channel,botId,write){
  const me=channel.guild?.members?.me;const permissions=me&&channel.permissionsFor(me);
  const required=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory];
  if(write)required.push(PermissionFlagsBits.SendMessages,PermissionFlagsBits.AttachFiles);
  if(!me||me.id!==botId||!permissions?.has(required))stop('CHANNEL_PERMISSION','Bouncer lacks the required Builders permissions.');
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
  catch{stop('HISTORY','Cannot inspect Builders history. Nothing sent.');}
  if(history?.size!==0)stop('HISTORY','Builders is not empty. Review existing messages before installing.');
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
    catch{stop('HISTORY','Cannot complete Builders history review. Nothing sent.');}
    if(!history||typeof history.values!=='function'||!Number.isInteger(history.size)||history.size<0||history.size>100)
      stop('HISTORY','Invalid Builders history response. Nothing sent.');
    if(history.size===0)return;
    if(page===20)stop('HISTORY_LIMIT','Builders history exceeds automatic review limit. Manual review required. Nothing sent.');
    let oldest=null,count=0;
    const seen=new Set();
    for(const message of history.values()){
      count++;
      if(!idOk(message?.id)||message.channelId!==channel.id||!idOk(message.author?.id)||seen.has(message.id)||
          (before&&BigInt(message.id)>=BigInt(before)))
        stop('HISTORY','Incomplete or inconsistent Builders history. Nothing sent.');
      seen.add(message.id);
      if(message.author.id===botId){
        if(!Array.isArray(message.components)||typeof message.attachments?.values!=='function')
          stop('HISTORY','Cannot classify a prior Bouncer message. Manual review required.');
        if(message.components.length>0||[...message.attachments.values()].some(a=>a.name==='builders-header.png'))
          stop('EXISTING_PANEL','Possible existing Bouncer panel. Manual review required; no replacement sent.');
      }
      if(oldest===null||BigInt(message.id)<BigInt(oldest))oldest=message.id;
    }
    if(count!==history.size||oldest===null)stop('HISTORY','Incomplete Builders history. Nothing sent.');
    before=oldest;
  }
  stop('HISTORY_LIMIT','Builders history could not be fully reviewed. Nothing sent.');
}
async function verifyRecovery(channel,prior,id,recoveryId,botId){
  checkRecord(prior,id);
  if(!idOk(recoveryId)||prior.messageId!==recoveryId)stop('RECOVERY_ID','Recovery requires the exact recorded message ID.');
  try{await fetchRecorded(channel,prior,botId);stop('PANEL_EXISTS','Recorded message still exists. Recovery refused.');}
  catch(e){if(!(e instanceof BuildersFailure)||e.code!=='PANEL_MISSING')throw e;}
  await emptyHistory(channel);
}
export function buildersDiagnostic(error,store){
  if(store.get(BUILDERS_KEY)&&store.get(BUILDERS_KEY).state!=='installed')
    return {code:'QUARANTINED',message:'Do not resend. Manual review of the installation record is required.'};
  return error instanceof BuildersFailure?{code:error.code,message:error.message}:
    {code:'UNEXPECTED',message:'Unexpected failure. Inspect the installation record before retrying.'};
}
export async function buildersStatus({channel,channelId,store,botId}){
  const id=configuredDestination(channelId);checkChannel(channel,id);requireAccess(channel,botId,false);
  const prior=store.get(BUILDERS_KEY);
  if(!prior)return 'Builders channel verified. No installation record.';
  checkRecord(prior,id);const message=await fetchRecorded(channel,prior,botId);
  return 'Builders panel verified: '+message.url+' (message ID: '+message.id+'; pinned: '+Boolean(message.pinned)+').';
}
// All mutations run under Bouncer's existing shared panel lock. No House record writes.
export async function publishBuilders({channel,channelId,store,botId,actorId,nonce,attachment,recoveryId=null,load=downloadBuildersArtwork,revalidate=()=>validateBuilders(channel.guild)}){
  const id=configuredDestination(channelId);checkChannel(channel,id);
  const prior=store.get(BUILDERS_KEY);let message,created=false;
  if(prior&&recoveryId===null){
    requireAccess(channel,botId,false);checkRecord(prior,id);message=await fetchRecorded(channel,prior,botId);
  }else{
    requireAccess(channel,botId,true);
    if(!idOk(nonce)||!idOk(actorId))stop('IDENTITY','Invalid operation identity.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await verifyFirstInstallHistory(channel,botId);
    const bytes=await load(attachment);const payload=buildBuilders(bytes);
    // Serialize before recording intent so local component validation cannot quarantine an unsent panel.
    payload.components.forEach(c=>c.toJSON());
    channel=await revalidate();checkChannel(channel,id);requireAccess(channel,botId,true);
    if(store.get(BUILDERS_KEY)!==prior)stop('RECORD','Installation record changed.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await verifyFirstInstallHistory(channel,botId);
    channel=await revalidate();checkChannel(channel,id);requireAccess(channel,botId,true);
    const pending={channelId:id,state:'pending',actorId,nonce,artworkSha256:ARTWORK_SHA256,startedAt:new Date().toISOString(),
      ...(recoveryId!==null?{supersededRecord:prior,recoveryReason:'discord_unknown_message'}:{})};
    try{store.set(BUILDERS_KEY,pending);}catch{stop('PERSIST_INTENT','Could not persist intent. Nothing sent.');}
    message=await channel.send({...payload,nonce,enforceNonce:true});checkOwned(message,channel,botId);
    store.set(BUILDERS_KEY,{...pending,state:'installed',messageId:message.id,installedAt:new Date().toISOString()});created=true;
  }
  let pinned=Boolean(message.pinned);
  if(!pinned){try{const current=await revalidate();checkChannel(current,id);requireAccess(current,botId,false);await message.pin('Approved Builders panel');pinned=true;}catch{/* owner may pin manually after verifying channel identity */}}
  return {message,created,pinned};
}
