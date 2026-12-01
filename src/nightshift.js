import { createHash } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, PermissionFlagsBits,
  SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { CLUB_GUILD } from './panel-control.js';
import { authorizedHouse, isMissingPanel, HOUSE_CHANNEL, HOUSE_STAFF, HOUSE_THREADS } from './house-management.js';
export const authorizedNightshift = authorizedHouse;
export const NIGHTSHIFT_KEY = 'managedNightshiftPanelV1';
export const ARTWORK_SIZE = 2634967;
export const ARTWORK_SHA256 = '3851e8449c74fdcb5e0a22b4e4c9771fafdc0142ff267e662a2e36bb643623f8';
export const DESTINATIONS = Object.freeze([
  Object.freeze({title:'DOOR DUTY',emoji:'🚪',copy:"Work Terry's door across three shifts. Spot suspicious links, protect secrets and verify issuers.",label:'Play Door Duty',url:'https://trustline-terry.xyz/play/door-duty/'}),
  Object.freeze({title:'CASE 001 — THE MISSING PAYMENT',emoji:'🕵️',copy:'Follow the evidence. Investigate the transaction. Discover what was actually delivered.',label:'Open Case 001',url:'https://trustline-terry.xyz/play/case-001/'}),
  Object.freeze({title:'CLUB PASSPORT',emoji:'🎟️',copy:'Your ranked play, personal records and achievements. Sign in with X or Discord.',label:'Club Passport',url:'https://trustline-terry.xyz/play/passport/'}),
  Object.freeze({title:'THE LEADERBOARD',emoji:'🏆',copy:'See who works the door best. Accuracy comes first.',label:'View Rankings',url:'https://trustline-terry.xyz/play/ranks/'})
]);
class NightshiftFailure extends Error {
  constructor(code,message){super(message);this.code=code;}
}
const stop=(code,message)=>{throw new NightshiftFailure(code,message);};
const idOk=id=>typeof id==='string'&&/^\d{17,20}$/.test(id);
export function configuredDestination(id=process.env.BOUNCER_NIGHTSHIFT_CHANNEL_ID){
  if(!idOk(id)||[HOUSE_CHANNEL,HOUSE_STAFF,...HOUSE_THREADS.map(t=>t.id)].includes(id))
    stop('DESTINATION_UNCONFIGURED','Configure the exact approved Nightshift channel ID first.');
  return id;
}
function checkChannel(channel,id){
  if(channel?.id!==id||channel.guildId!==CLUB_GUILD||channel.type!==ChannelType.GuildText||
      channel.name?.normalize('NFKC').replace(/[^a-zA-Z]/g,'').toLowerCase()!=='nightshift')
    stop('DESTINATION_IDENTITY','The configured destination is not the official Nightshift text channel.');
}
export async function validateNightshift(guild,channelId=process.env.BOUNCER_NIGHTSHIFT_CHANNEL_ID){
  const id=configuredDestination(channelId);
  if(guild?.id!==CLUB_GUILD)stop('GUILD','Wrong guild.');
  let channel;try{channel=await guild.channels.fetch(id,{force:true});}
  catch{stop('CHANNEL_FETCH','Cannot fetch Nightshift. Check channel access.');}
  checkChannel(channel,id);
  return channel;
}
export function approvedNightshiftArtwork(bytes){
  return Buffer.isBuffer(bytes)&&bytes.length===ARTWORK_SIZE&&createHash('sha256').update(bytes).digest('hex')===ARTWORK_SHA256;
}
export async function downloadNightshiftArtwork(attachment,request=fetch){
  if(!attachment)stop('ARTWORK_MISSING','Attach the approved Nightshift PNG in the artwork option.');
  if(attachment.size!==ARTWORK_SIZE||attachment.contentType!=='image/png'||!idOk(attachment.id))
    stop('ARTWORK_METADATA','Attach the original Nightshift PNG as a file (2,634,967 bytes).');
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
  if(!approvedNightshiftArtwork(bytes))stop('ARTWORK_HASH','Artwork does not match the approved Nightshift PNG.');
  return bytes;
}
export function buildNightshift(bytes){
  const text=content=>new TextDisplayBuilder().setContent(content);
  const separator=()=>new SeparatorBuilder().setDivider(true);
  const panel=new ContainerBuilder().setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
      .setURL('attachment://nightshift-header.png').setDescription('The Trustline Club — Nightshift')))
    .addTextDisplayComponents(text('# The City Never Sleeps.\nThink sharp. Work the door. Follow the evidence. Make your name at the Club.'));
  for(const d of DESTINATIONS){
    panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('## '+d.emoji+' '+d.title+'\n'+d.copy))
      .addActionRowComponents(new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link)
        .setLabel(d.label).setEmoji(d.emoji).setURL(d.url)));
  }
  panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('*Casual play requires no account or wallet.*\n— Terry'));
  return {flags:MessageFlags.IsComponentsV2,components:[panel],files:[{attachment:bytes,name:'nightshift-header.png'}],allowedMentions:{parse:[]}};
}
function checkOwned(message,channel,botId,expectedId){
  if(!idOk(message?.id)||(expectedId&&message.id!==expectedId)||message.channelId!==channel.id||
    message.author?.id!==botId||message.webhookId)stop('OWNERSHIP','Panel ownership or identity mismatch.');
}
function requireAccess(channel,botId,write){
  const me=channel.guild?.members?.me;const permissions=me&&channel.permissionsFor(me);
  const required=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory];
  if(write)required.push(PermissionFlagsBits.SendMessages,PermissionFlagsBits.AttachFiles);
  if(!me||me.id!==botId||!permissions?.has(required))stop('CHANNEL_PERMISSION','Bouncer lacks the required Nightshift permissions.');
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
  catch{stop('HISTORY','Cannot inspect Nightshift history. Nothing sent.');}
  if(history?.size!==0)stop('HISTORY','Nightshift is not empty. Review existing messages before installing.');
}
async function verifyRecovery(channel,prior,id,recoveryId,botId){
  checkRecord(prior,id);
  if(!idOk(recoveryId)||prior.messageId!==recoveryId)stop('RECOVERY_ID','Recovery requires the exact recorded message ID.');
  try{await fetchRecorded(channel,prior,botId);stop('PANEL_EXISTS','Recorded message still exists. Recovery refused.');}
  catch(e){if(!(e instanceof NightshiftFailure)||e.code!=='PANEL_MISSING')throw e;}
  await emptyHistory(channel);
}
export function nightshiftDiagnostic(error,store){
  if(store.get(NIGHTSHIFT_KEY)&&store.get(NIGHTSHIFT_KEY).state!=='installed')
    return {code:'QUARANTINED',message:'Do not resend. Manual review of the installation record is required.'};
  return error instanceof NightshiftFailure?{code:error.code,message:error.message}:
    {code:'UNEXPECTED',message:'Unexpected failure. Inspect the installation record before retrying.'};
}
export async function nightshiftStatus({channel,channelId,store,botId}){
  const id=configuredDestination(channelId);checkChannel(channel,id);requireAccess(channel,botId,false);
  const prior=store.get(NIGHTSHIFT_KEY);
  if(!prior)return 'Nightshift channel verified. No installation record.';
  checkRecord(prior,id);const message=await fetchRecorded(channel,prior,botId);
  return 'Nightshift panel verified: '+message.url+' (message ID: '+message.id+'; pinned: '+Boolean(message.pinned)+').';
}
// All mutations run under Bouncer's existing shared panel lock. No House record writes.
export async function publishNightshift({channel,channelId,store,botId,actorId,nonce,attachment,recoveryId=null,load=downloadNightshiftArtwork}){
  const id=configuredDestination(channelId);checkChannel(channel,id);
  const prior=store.get(NIGHTSHIFT_KEY);let message,created=false;
  if(prior&&recoveryId===null){
    requireAccess(channel,botId,false);checkRecord(prior,id);message=await fetchRecorded(channel,prior,botId);
  }else{
    requireAccess(channel,botId,true);
    if(!idOk(nonce)||!idOk(actorId))stop('IDENTITY','Invalid operation identity.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await emptyHistory(channel);
    const bytes=await load(attachment);const payload=buildNightshift(bytes);
    // Serialize before recording intent so local component validation cannot quarantine an unsent panel.
    payload.components.forEach(c=>c.toJSON());
    if(store.get(NIGHTSHIFT_KEY)!==prior)stop('RECORD','Installation record changed.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await emptyHistory(channel);
    const pending={channelId:id,state:'pending',actorId,nonce,artworkSha256:ARTWORK_SHA256,startedAt:new Date().toISOString(),
      ...(recoveryId!==null?{supersededRecord:prior,recoveryReason:'discord_unknown_message'}:{})};
    try{store.set(NIGHTSHIFT_KEY,pending);}catch{stop('PERSIST_INTENT','Could not persist intent. Nothing sent.');}
    message=await channel.send({...payload,nonce,enforceNonce:true});checkOwned(message,channel,botId);
    store.set(NIGHTSHIFT_KEY,{...pending,state:'installed',messageId:message.id,installedAt:new Date().toISOString()});created=true;
  }
  let pinned=Boolean(message.pinned);
  if(!pinned){try{await message.pin('Approved Nightshift panel');pinned=true;}catch{/* owner may pin manually */}}
  return {message,created,pinned};
}
