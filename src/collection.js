import { createHash } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, PermissionFlagsBits,
  SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { CLUB_GUILD } from './panel-control.js';
import { authorizedHouse, isMissingPanel, HOUSE_CHANNEL, HOUSE_STAFF, HOUSE_THREADS } from './house-management.js';
export const authorizedCollection = authorizedHouse;
export const COLLECTION_CHANNEL = '1577205863754637472';
export const COLLECTION_KEY = 'managedCollectionPanelV1';
export const ARTWORK_SIZE = 2063597;
export const ARTWORK_SHA256 = '0a679e6d959dbcaf2055c0df7926c08fd60b0efd0cbc71e7c8c1edd42f213404';
export const DESTINATIONS = Object.freeze([
  Object.freeze({title:'TRUSTLINE TERRY GENESIS',emoji:'👑',copy:'**IN DEVELOPMENT** — A planned collection of 2,012 digital collectibles. Explore the artwork, traits and creative vision.',label:'Explore Genesis',url:'https://trustline-terry.xyz/collection/'}),
  Object.freeze({title:'BEHIND THE ART',emoji:'🎨',copy:'Discover the original character and the identity behind every collectible.',label:'Meet Terry',url:'https://trustline-terry.xyz/terry/'}),
  Object.freeze({title:'THE MERCHANDISE',emoji:'🧥',copy:'Physical expressions of Trustline Club culture. Official releases will be announced through The Marquee.'}),
  Object.freeze({title:'COLLECT RESPONSIBLY',emoji:'🔒',copy:'No official Genesis mint is currently announced. Never trust unofficial mint links or share your wallet secrets.',label:'Official Announcements',url:'https://discord.com/channels/'+CLUB_GUILD+'/1554584541186883686'})
]);
class CollectionFailure extends Error {
  constructor(code,message){super(message);this.code=code;}
}
const stop=(code,message)=>{throw new CollectionFailure(code,message);};
const idOk=id=>typeof id==='string'&&/^\d{17,20}$/.test(id);
export function configuredDestination(id=COLLECTION_CHANNEL){
  if(id!==COLLECTION_CHANNEL)
    stop('DESTINATION_UNCONFIGURED','Configure the exact approved Collection channel ID first.');
  return id;
}
function checkChannel(channel,id){
  if(channel?.id!==id||channel.guildId!==CLUB_GUILD||channel.type!==ChannelType.GuildText||
      channel.name?.normalize('NFKC').replace(/[^a-zA-Z]/g,'').toLowerCase()!=='collection')
    stop('DESTINATION_IDENTITY','The configured destination is not the official Collection text channel.');
}
export async function validateCollection(guild,channelId=COLLECTION_CHANNEL){
  const id=configuredDestination(channelId);
  if(guild?.id!==CLUB_GUILD)stop('GUILD','Wrong guild.');
  let channel;try{channel=await guild.channels.fetch(id,{force:true});}
  catch{stop('CHANNEL_FETCH','Cannot fetch Collection. Check channel access.');}
  checkChannel(channel,id);
  return channel;
}
export function approvedCollectionArtwork(bytes){
  return Buffer.isBuffer(bytes)&&bytes.length===ARTWORK_SIZE&&createHash('sha256').update(bytes).digest('hex')===ARTWORK_SHA256;
}
export async function downloadCollectionArtwork(attachment,request=fetch){
  if(!attachment)stop('ARTWORK_MISSING','Attach the approved Collection PNG in the artwork option.');
  if(attachment.size!==ARTWORK_SIZE||attachment.contentType!=='image/png'||!idOk(attachment.id))
    stop('ARTWORK_METADATA','Attach the original Collection PNG as a file (2,063,597 bytes).');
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
  if(!approvedCollectionArtwork(bytes))stop('ARTWORK_HASH','Artwork does not match the approved Collection PNG.');
  return bytes;
}
export function buildCollection(bytes){
  const text=content=>new TextDisplayBuilder().setContent(content);
  const separator=()=>new SeparatorBuilder().setDivider(true);
  const panel=new ContainerBuilder().setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
      .setURL('attachment://collection-header.png').setDescription('The Trustline Club — Collection')))
    .addTextDisplayComponents(text('# More Than a Collectible.\nEvery piece carries a little of Terry’s world.'));
  for(const d of DESTINATIONS){
    panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('## '+d.emoji+' '+d.title+'\n'+d.copy));
    if(d.url)panel.addActionRowComponents(new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link)
        .setLabel(d.label).setEmoji(d.emoji).setURL(d.url)));
  }
  panel.addSeparatorComponents(separator()).addTextDisplayComponents(text('*Original art. Original identity.*\n— The Trustline Club'));
  return {flags:MessageFlags.IsComponentsV2,components:[panel],files:[{attachment:bytes,name:'collection-header.png'}],allowedMentions:{parse:[]}};
}
function checkOwned(message,channel,botId,expectedId){
  if(!idOk(message?.id)||(expectedId&&message.id!==expectedId)||message.channelId!==channel.id||
    message.author?.id!==botId||message.webhookId)stop('OWNERSHIP','Panel ownership or identity mismatch.');
}
function requireAccess(channel,botId,write){
  const me=channel.guild?.members?.me;const permissions=me&&channel.permissionsFor(me);
  const required=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory];
  if(write)required.push(PermissionFlagsBits.SendMessages,PermissionFlagsBits.AttachFiles);
  if(!me||me.id!==botId||!permissions?.has(required))stop('CHANNEL_PERMISSION','Bouncer lacks the required Collection permissions.');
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
  catch{stop('HISTORY','Cannot inspect Collection history. Nothing sent.');}
  if(history?.size!==0)stop('HISTORY','Collection is not empty. Review existing messages before installing.');
}
async function verifyRecovery(channel,prior,id,recoveryId,botId){
  checkRecord(prior,id);
  if(!idOk(recoveryId)||prior.messageId!==recoveryId)stop('RECOVERY_ID','Recovery requires the exact recorded message ID.');
  try{await fetchRecorded(channel,prior,botId);stop('PANEL_EXISTS','Recorded message still exists. Recovery refused.');}
  catch(e){if(!(e instanceof CollectionFailure)||e.code!=='PANEL_MISSING')throw e;}
  await emptyHistory(channel);
}
export function collectionDiagnostic(error,store){
  if(store.get(COLLECTION_KEY)&&store.get(COLLECTION_KEY).state!=='installed')
    return {code:'QUARANTINED',message:'Do not resend. Manual review of the installation record is required.'};
  return error instanceof CollectionFailure?{code:error.code,message:error.message}:
    {code:'UNEXPECTED',message:'Unexpected failure. Inspect the installation record before retrying.'};
}
export async function collectionStatus({channel,channelId,store,botId}){
  const id=configuredDestination(channelId);checkChannel(channel,id);requireAccess(channel,botId,false);
  const prior=store.get(COLLECTION_KEY);
  if(!prior)return 'Collection channel verified. No installation record.';
  checkRecord(prior,id);const message=await fetchRecorded(channel,prior,botId);
  return 'Collection panel verified: '+message.url+' (message ID: '+message.id+'; pinned: '+Boolean(message.pinned)+').';
}
// All mutations run under Bouncer's existing shared panel lock. No House record writes.
export async function publishCollection({channel,channelId,store,botId,actorId,nonce,attachment,recoveryId=null,load=downloadCollectionArtwork}){
  const id=configuredDestination(channelId);checkChannel(channel,id);
  const prior=store.get(COLLECTION_KEY);let message,created=false;
  if(prior&&recoveryId===null){
    requireAccess(channel,botId,false);checkRecord(prior,id);message=await fetchRecorded(channel,prior,botId);
  }else{
    requireAccess(channel,botId,true);
    if(!idOk(nonce)||!idOk(actorId))stop('IDENTITY','Invalid operation identity.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await emptyHistory(channel);
    const bytes=await load(attachment);const payload=buildCollection(bytes);
    // Serialize before recording intent so local component validation cannot quarantine an unsent panel.
    payload.components.forEach(c=>c.toJSON());
    if(store.get(COLLECTION_KEY)!==prior)stop('RECORD','Installation record changed.');
    if(recoveryId!==null)await verifyRecovery(channel,prior,id,recoveryId,botId);else await emptyHistory(channel);
    const pending={channelId:id,state:'pending',actorId,nonce,artworkSha256:ARTWORK_SHA256,startedAt:new Date().toISOString(),
      ...(recoveryId!==null?{supersededRecord:prior,recoveryReason:'discord_unknown_message'}:{})};
    try{store.set(COLLECTION_KEY,pending);}catch{stop('PERSIST_INTENT','Could not persist intent. Nothing sent.');}
    message=await channel.send({...payload,nonce,enforceNonce:true});checkOwned(message,channel,botId);
    store.set(COLLECTION_KEY,{...pending,state:'installed',messageId:message.id,installedAt:new Date().toISOString()});created=true;
  }
  let pinned=Boolean(message.pinned);
  if(!pinned){try{await message.pin('Approved Collection panel');pinned=true;}catch{/* owner may pin manually */}}
  return {message,created,pinned};
}
