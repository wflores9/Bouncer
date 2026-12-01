import { createHash } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, PermissionFlagsBits,
  SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { CLUB_GUILD } from './panel-control.js';
import { authorizedHouse, isMissingPanel } from './house-management.js';
export const authorizedLounge = authorizedHouse;
export const LOUNGE_CHANNEL = '1554566359025717322';
export const VELVET_CHANNEL = '1554566359025717323';
export const LOUNGE_KEY = 'managedLoungePanelV1';
export const ARTWORK_SIZE = 2389496;
export const ARTWORK_SHA256 = '9eab6f5f35dc6c4e019fdc3207e3f63be138391ef34df5e92cfdec693203d514';
export const DESTINATIONS = Object.freeze([
  Object.freeze({title:'THE CONVERSATION',emoji:'🥃',copy:"Talk culture, music, gaming, the Ledger or whatever’s happening in your world."}),
  Object.freeze({title:'THE REGULARS',emoji:'🤝',copy:'Introduce yourself. Meet someone new. Make connections that last beyond the screen.'}),
  Object.freeze({title:'THE VELVET ROOM',emoji:'🎙️',copy:"Take the conversation live. Join the Club’s voice lounge for casual conversations and community nights.",label:'Open the Velvet Room',url:'https://discord.com/channels/'+CLUB_GUILD+'/'+VELVET_CHANNEL}),
  Object.freeze({title:'HOUSE ETIQUETTE',emoji:'📜',copy:'Respect the people. Respect the room. Keep the conversation genuine.',label:'Read the House Code',url:'https://discord.com/channels/'+CLUB_GUILD+'/1554584516612595732'})
]);
class LoungeFailure extends Error {
  constructor(code,message){super(message);this.code=code;}
}
const stop=(code,message)=>{throw new LoungeFailure(code,message);};
const idOk=id=>typeof id==='string'&&/^\d{17,20}$/.test(id);
export function configuredDestination(id=LOUNGE_CHANNEL){
  if(id!==LOUNGE_CHANNEL)
    stop('DESTINATION_UNCONFIGURED','Configure the exact approved Lounge channel ID first.');
  return id;
}
function checkChannel(channel,id){
  if(channel?.id!==id||channel.guildId!==CLUB_GUILD||channel.type!==ChannelType.GuildText||
      channel.name?.normalize('NFKC').replace(/[^a-zA-Z]/g,'').toLowerCase()!=='lounge')
    stop('DESTINATION_IDENTITY','The configured destination is not the official Lounge text channel.');
}
export async function validateLounge(guild,channelId=LOUNGE_CHANNEL){
  const id=configuredDestination(channelId);
  if(guild?.id!==CLUB_GUILD)stop('GUILD','Wrong guild.');
  let channel;try{channel=await guild.channels.fetch(id,{force:true});}
  catch{stop('CHANNEL_FETCH','Cannot fetch Lounge. Check channel access.');}
  checkChannel(channel,id);
  let velvet,code;
  try{velvet=await guild.channels.fetch(VELVET_CHANNEL,{force:true});code=await guild.channels.fetch('1554584516612595732',{force:true});}
  catch{stop('LINK_FETCH','Cannot verify Velvet Room or House Code.');}
  if(velvet?.id!==VELVET_CHANNEL||velvet.guildId!==CLUB_GUILD||velvet.type!==ChannelType.GuildVoice||
     velvet.name?.normalize('NFKC').replace(/[^a-zA-Z]/g,'').toLowerCase()!=='velvetroom')
    stop('VOICE_IDENTITY','Velvet Room is not the approved voice channel.');
  if(code?.id!=='1554584516612595732'||code.guildId!==CLUB_GUILD||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(code.type))
    stop('HOUSE_CODE_IDENTITY','House Code destination could not be verified.');
  return channel;
}
export function approvedLoungeArtwork(bytes){
  return Buffer.isBuffer(bytes)&&bytes.length===ARTWORK_SIZE&&createHash('sha256').update(bytes).digest('hex')===ARTWORK_SHA256;
}
export async function downloadLoungeArtwork(attachment,request=fetch){
  if(!attachment)stop('ARTWORK_MISSING','Attach the approved Lounge PNG in the artwork option.');
  if(attachment.size!==ARTWORK_SIZE||attachment.contentType!=='image/png'||!idOk(attachment.id))
    stop('ARTWORK_METADATA','Attach the original Lounge PNG as a file (2,389,496 bytes).');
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
  if(!approvedLoungeArtwork(bytes))stop('ARTWORK_HASH','Artwork does not match the approved Lounge PNG.');
  return bytes;
}
export function buildLounge(bytes){
  const text=content=>new TextDisplayBuilder().setContent(content);
  const separator=()=>new SeparatorBuilder().setDivider(true);
  const panel=new ContainerBuilder().setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
      .setURL('attachment://lounge-header.png').setDescription('The Trustline Club — Lounge')))
    .addTextDisplayComponents(text('# Good Company. Better Nights.\nPull up a chair. You’ve got a place at the table.'));
  for(const d of DESTINATIONS){
    panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('## '+d.emoji+' '+d.title+'\n'+d.copy));
    if(d.url)panel.addActionRowComponents(new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link)
        .setLabel(d.label).setEmoji(d.emoji).setURL(d.url)));
  }
  panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('*Good tokens. Better people.*\n— Terry'));
  return {flags:MessageFlags.IsComponentsV2,components:[panel],files:[{attachment:bytes,name:'lounge-header.png'}],allowedMentions:{parse:[]}};
}
function checkOwned(message,channel,botId,expectedId){
  if(!idOk(message?.id)||(expectedId&&message.id!==expectedId)||message.channelId!==channel.id||
    message.author?.id!==botId||message.webhookId)stop('OWNERSHIP','Panel ownership or identity mismatch.');
}
function requireAccess(channel,botId,write){
  const me=channel.guild?.members?.me;const permissions=me&&channel.permissionsFor(me);
  const required=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory];
  if(write)required.push(PermissionFlagsBits.SendMessages,PermissionFlagsBits.AttachFiles);
  if(!me||me.id!==botId||!permissions?.has(required))stop('CHANNEL_PERMISSION','Bouncer lacks the required Lounge permissions.');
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
  catch{stop('HISTORY','Cannot inspect Lounge history. Nothing sent.');}
  if(history?.size!==0)stop('HISTORY','Lounge is not empty. Review existing messages before installing.');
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
    catch{stop('HISTORY','Cannot complete Lounge history review. Nothing sent.');}
    if(!history||typeof history.values!=='function'||!Number.isInteger(history.size)||history.size<0||history.size>100)
      stop('HISTORY','Invalid Lounge history response. Nothing sent.');
    if(history.size===0)return;
    if(page===20)stop('HISTORY_LIMIT','Lounge history exceeds automatic review limit. Manual review required. Nothing sent.');
    let oldest=null,count=0;
    const seen=new Set();
    for(const message of history.values()){
      count++;
      if(!idOk(message?.id)||message.channelId!==channel.id||!idOk(message.author?.id)||seen.has(message.id)||
          (before&&BigInt(message.id)>=BigInt(before)))
        stop('HISTORY','Incomplete or inconsistent Lounge history. Nothing sent.');
      seen.add(message.id);
      if(message.author.id===botId){
        if(!Array.isArray(message.components)||typeof message.attachments?.values!=='function')
          stop('HISTORY','Cannot classify a prior Bouncer message. Manual review required.');
        if(message.components.length>0||[...message.attachments.values()].some(a=>a.name==='lounge-header.png'))
          stop('EXISTING_PANEL','Possible existing Bouncer panel. Manual review required; no replacement sent.');
      }
      if(oldest===null||BigInt(message.id)<BigInt(oldest))oldest=message.id;
    }
    if(count!==history.size||oldest===null)stop('HISTORY','Incomplete Lounge history. Nothing sent.');
    before=oldest;
  }
  stop('HISTORY_LIMIT','Lounge history could not be fully reviewed. Nothing sent.');
}
async function verifyRecovery(channel,prior,id,recoveryId,botId){
  checkRecord(prior,id);
  if(!idOk(recoveryId)||prior.messageId!==recoveryId)stop('RECOVERY_ID','Recovery requires the exact recorded message ID.');
  try{await fetchRecorded(channel,prior,botId);stop('PANEL_EXISTS','Recorded message still exists. Recovery refused.');}
  catch(e){if(!(e instanceof LoungeFailure)||e.code!=='PANEL_MISSING')throw e;}
  await emptyHistory(channel);
}
export function loungeDiagnostic(error,store){
  if(store.get(LOUNGE_KEY)&&store.get(LOUNGE_KEY).state!=='installed')
    return {code:'QUARANTINED',message:'Do not resend. Manual review of the installation record is required.'};
  return error instanceof LoungeFailure?{code:error.code,message:error.message}:
    {code:'UNEXPECTED',message:'Unexpected failure. Inspect the installation record before retrying.'};
}
export async function loungeStatus({channel,channelId,store,botId}){
  const id=configuredDestination(channelId);checkChannel(channel,id);requireAccess(channel,botId,false);
  const prior=store.get(LOUNGE_KEY);
  if(!prior)return 'Lounge channel verified. No installation record.';
  checkRecord(prior,id);const message=await fetchRecorded(channel,prior,botId);
  return 'Lounge panel verified: '+message.url+' (message ID: '+message.id+'; pinned: '+Boolean(message.pinned)+').';
}
// All mutations run under Bouncer's existing shared panel lock. No House record writes.
export async function publishLounge({channel,channelId,store,botId,actorId,nonce,attachment,recoveryId=null,load=downloadLoungeArtwork}){
  const id=configuredDestination(channelId);checkChannel(channel,id);
  const prior=store.get(LOUNGE_KEY);let message,created=false;
  if(prior&&recoveryId===null){
    requireAccess(channel,botId,false);checkRecord(prior,id);message=await fetchRecorded(channel,prior,botId);
  }else{
    requireAccess(channel,botId,true);
    if(!idOk(nonce)||!idOk(actorId))stop('IDENTITY','Invalid operation identity.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await verifyFirstInstallHistory(channel,botId);
    const bytes=await load(attachment);const payload=buildLounge(bytes);
    // Serialize before recording intent so local component validation cannot quarantine an unsent panel.
    payload.components.forEach(c=>c.toJSON());
    if(store.get(LOUNGE_KEY)!==prior)stop('RECORD','Installation record changed.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await verifyFirstInstallHistory(channel,botId);
    const pending={channelId:id,state:'pending',actorId,nonce,artworkSha256:ARTWORK_SHA256,startedAt:new Date().toISOString(),
      ...(recoveryId!==null?{supersededRecord:prior,recoveryReason:'discord_unknown_message'}:{})};
    try{store.set(LOUNGE_KEY,pending);}catch{stop('PERSIST_INTENT','Could not persist intent. Nothing sent.');}
    message=await channel.send({...payload,nonce,enforceNonce:true});checkOwned(message,channel,botId);
    store.set(LOUNGE_KEY,{...pending,state:'installed',messageId:message.id,installedAt:new Date().toISOString()});created=true;
  }
  let pinned=Boolean(message.pinned);
  if(!pinned){try{await message.pin('Approved Lounge panel');pinned=true;}catch{/* owner may pin manually */}}
  return {message,created,pinned};
}
