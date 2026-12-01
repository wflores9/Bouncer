import { createHash } from 'node:crypto';
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType,
  ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
  MessageFlags, PermissionFlagsBits, SeparatorBuilder, TextDisplayBuilder,
} from 'discord.js';
import { CLUB_GUILD } from './panel-control.js';

export const HOUSE_CHANNEL = '1577205626788905054';
export const HOUSE_STAFF = '1554585391649128580';
export const HOUSE_KEY = 'managedHousePanelV1';
export const ARTWORK_SHA256 = 'cdc5ef10b2ffb6bd97e3ee9f1646b2f686b6c1f2cf69dc93a64e472c6390146e';
export const ARTWORK_SIZE = 2249737;
// Prior layout migration signature only; no Soundtrack validation or navigation.
export const HOUSE_SOUNDTRACK = '1577440877792600074';
// Historical layout signature only. Never fetch or publish links to these threads.
export const HOUSE_THREADS = Object.freeze([
  Object.freeze({ id: '1577325842017558579', label: 'Meet the Cast', emoji: '🎭', title: 'THE CAST', copy: "Meet the personalities who bring Terry's world to life." }),
  Object.freeze({ id: '1577325888322928711', label: 'Explore the Soundtrack', emoji: '🎷', title: 'THE SOUNDTRACK', copy: 'Original music. Late nights. The sound of the city.' }),
  Object.freeze({ id: '1577325932572835951', label: 'Read the Chronicles', emoji: '📖', title: 'THE CHRONICLES', copy: "Comics, episodes and stories from the streets of Terry's world." }),
]);

// Owner-only, exact guild and staff channel. No wallet, gate or role mutation.
export function authorizedHouse(i, configuredGuild) {
  return Boolean(configuredGuild === CLUB_GUILD && i.guildId === CLUB_GUILD &&
    i.channelId === HOUSE_STAFF && i.guild?.id === CLUB_GUILD &&
    i.user?.id && i.user.id === i.guild.ownerId &&
    i.memberPermissions?.has(PermissionFlagsBits.Administrator));
}

class HouseFailure extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
export function houseDiagnostic(error, store) {
  const record = store.get(HOUSE_KEY);
  if (record && record.state !== 'installed') return { code: 'QUARANTINED', message: 'Do not resend. Manual review of the installation record is required.' };
  return error instanceof HouseFailure ? { code: error.code, message: error.message } :
    { code: 'UNEXPECTED', message: 'Unexpected failure. Check the installation record before retrying.' };
}
export async function validateHouse(guild) {
  if (guild?.id !== CLUB_GUILD) throw new HouseFailure('GUILD', 'Wrong guild.');
  let channel;
  try { channel = await guild.channels.fetch(HOUSE_CHANNEL, { force: true }); }
  catch { throw new HouseFailure('HOUSE_FETCH', 'Bouncer cannot fetch The House channel. Check View Channel permission.'); }
  if (channel?.id !== HOUSE_CHANNEL || channel.guildId !== CLUB_GUILD ||
      channel.type !== ChannelType.GuildText) throw new HouseFailure('HOUSE_IDENTITY', 'The House is not the approved guild text channel.');
  return channel;
}

export function approvedArtwork(bytes) {
  return Buffer.isBuffer(bytes) && bytes.length === ARTWORK_SIZE &&
    createHash('sha256').update(bytes).digest('hex') === ARTWORK_SHA256;
}

export async function downloadArtwork(attachment, request = fetch) {
  if (!attachment) throw new HouseFailure('ARTWORK_MISSING', 'Attach the current approved PNG in the artwork option.');
  if (attachment.size !== ARTWORK_SIZE ||
      attachment.contentType !== 'image/png' || !/^\d{17,20}$/.test(attachment.id)) {
    throw new HouseFailure('ARTWORK_METADATA', 'Attach the current approved PNG as a file (2,249,737 bytes), not old artwork or a recompressed image.');
  }
  const u = new URL(attachment.url);
  if (u.origin !== 'https://cdn.discordapp.com' || u.username || u.password ||
      u.hash || !new RegExp('^/(?:attachments|ephemeral-attachments)/\\d{17,20}/' +
        attachment.id + '/[^/]+$').test(u.pathname)) {
    throw new HouseFailure('ARTWORK_SOURCE', 'Untrusted artwork source.');
  }
  let response;
  try { response = await request(u.href, { redirect: 'error', signal: AbortSignal.timeout(15000) }); }
  catch { throw new HouseFailure('ARTWORK_FETCH', 'Discord artwork download failed.'); }
  if (!response.ok || !response.body) throw new HouseFailure('ARTWORK_FETCH', 'Artwork unavailable.');
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > ARTWORK_SIZE) throw new HouseFailure('ARTWORK_SIZE', 'Artwork exceeds approved size.');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = Buffer.concat(chunks);
  if (!approvedArtwork(bytes)) throw new HouseFailure('ARTWORK_HASH', 'Artwork does not match the approved PNG.');
  return bytes;
}

const legacyHouseIntro = '# Every House Has a Story.\nBehind the velvet rope lives a world of personalities, music and unforgettable nights.';
const houseFooter = '*Original characters. Original culture.*\n— The Trustline Club';
const previousHouseSections = Object.freeze([
  { emoji:'🎭', title:'THE CAST', copy:"Meet the personalities who bring Terry's world to life. Official character profiles, artwork and introductions are published here in The House." },
  { emoji:'📖', title:'THE CHRONICLES', copy:"Comics, episodes and stories from the streets of Terry's world. Discover official lore and upcoming chapters right here in The House." },
  { emoji:'🎷', title:'THE SOUNDTRACK', copy:'Original music. Late nights. The sound of the city. Visit our dedicated Soundtrack channel for the official records and listening links.', id:HOUSE_SOUNDTRACK, label:'Explore the Soundtrack' }
]);
const houseIntro = '# Every House Has a Story.\nBehind the velvet rope lives an entire universe of personalities, stories and unforgettable nights.\n\nDiscover the official characters, comics, episodes, artwork and lore of Trustline Terry.\n\nThis is where our stories come to life. The heart of the Club. The culture behind the community.';
function houseContainer(gallery, sections = [], intro = houseIntro) {
  const text = content => new TextDisplayBuilder().setContent(content);
  const separator = () => new SeparatorBuilder().setDivider(true);
  const container = new ContainerBuilder().setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(gallery).addTextDisplayComponents(text(intro));
  for (const t of sections) {
    container.addSeparatorComponents(separator())
      .addTextDisplayComponents(text('## ' + t.emoji + ' ' + t.title + '\n' + t.copy));
    if(t.id) container.addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(t.label)
        .setEmoji(t.emoji).setURL('https://discord.com/channels/' + CLUB_GUILD + '/' + t.id)));
  }
  return container.addSeparatorComponents(separator()).addTextDisplayComponents(text(houseFooter));
}
function houseGallery(){
  return new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
    .setURL('attachment://the-house-header.png').setDescription('The Trustline Club — The House'));
}
export function buildHouse(bytes) {
  return { flags:MessageFlags.IsComponentsV2, components:[houseContainer(houseGallery())],
    files:[{attachment:bytes,name:'the-house-header.png'}], allowedMentions:{parse:[]} };
}
// Compare only the intended editorial layout, ignoring Discord-assigned component IDs.
// Reject unknown component kinds, extra controls or edited text instead of overwriting them.
function bodySignature(children){
  return JSON.stringify(children.map(c=>{
    if(c.type===10) return [10,c.content];
    if(c.type===14) return [14,c.divider??true,c.spacing??1];
    if(c.type===1&&Array.isArray(c.components)) return [1,c.components.map(b=>[
      b.type,b.style,b.label,b.url,b.emoji?.name??null,b.emoji?.id??null,Boolean(b.disabled),b.custom_id??null])];
    return ['unexpected',c.type];
  }));
}
const asJson = c => typeof c?.toJSON==='function'?c.toJSON():c;
function existingHouseLayout(message) {
  const fail=()=>{throw new HouseFailure('PANEL_LAYOUT','Recorded House panel does not match the approved legacy or updated layout. Nothing edited.');};
  if(!Array.isArray(message.components)||message.components.length!==1)fail();
  const container=asJson(message.components[0]);
  if(container?.type!==17||container.accent_color!==0xD4AF37||container.spoiler||
     !Array.isArray(container.components))fail();
  const [gallery,...body]=container.components;
  if(gallery?.type!==12||gallery.items?.length!==1||
     gallery.items[0].description!=='The Trustline Club — The House')fail();
  const attachments=message.attachments;
  if(typeof attachments?.values!=='function'||attachments.size!==1)fail();
  const [art]=[...attachments.values()];
  if(!/^\d{17,20}$/.test(art?.id)||art.name!=='the-house-header.png'||art.size!==ARTWORK_SIZE)fail();
  // Discord resolves attachment:// to a CDN URL after publication.
  const media=gallery.items[0].media?.url;
  if(typeof media!=='string'||!(media==='attachment://the-house-header.png'||media===art.url||
    (media.startsWith('https://cdn.discordapp.com/attachments/'+HOUSE_CHANNEL+'/'+art.id+'/')&&
      new URL(media).pathname.endsWith('/the-house-header.png'))))fail();
  const signature=bodySignature(body);
  const current=houseContainer(houseGallery()).toJSON();
  const legacy=houseContainer(houseGallery(),HOUSE_THREADS,legacyHouseIntro).toJSON();
  const previous=houseContainer(houseGallery(),previousHouseSections,legacyHouseIntro).toJSON();
  if(signature===bodySignature(current.components.slice(1)))return {state:'current',attachmentId:art.id};
  if(signature!==bodySignature(legacy.components.slice(1))&&signature!==bodySignature(previous.components.slice(1)))fail();
  // Keep the already-published media gallery, no new files or attachments.
  return {state:'legacy',attachmentId:art.id,components:[{...container,components:[gallery,...current.components.slice(1)]}]};
}
export async function refreshHouse({channel,store,botId,revalidate=()=>validateHouse(channel.guild)}){
  const checkDestination=c=>{
    if(c?.id!==HOUSE_CHANNEL||c.guildId!==CLUB_GUILD||c.type!==ChannelType.GuildText)
      throw new HouseFailure('HOUSE_IDENTITY','Incorrect House destination.');
    const me=c.guild?.members?.me;
    if(me?.id!==botId||!c.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.SendMessages]))
      throw new HouseFailure('HOUSE_PERMISSION','Bouncer lacks required House permissions. Nothing edited.');
  };
  checkDestination(channel);
  const prior=store.get(HOUSE_KEY);
  if(prior?.state!=='installed'||prior.channelId!==HOUSE_CHANNEL||!/^\d{17,20}$/.test(prior.messageId))
    throw new HouseFailure('RECORD','No valid installed House record. Nothing edited.');
  const original=await fetchRecordedPanel(channel,prior);
  checkOwned(original,channel,botId,prior.messageId);
  const initial=existingHouseLayout(original);
  channel=await revalidate();checkDestination(channel);
  if(store.get(HOUSE_KEY)!==prior)throw new HouseFailure('RECORD','Installation record changed. Nothing edited.');
  const message=await fetchRecordedPanel(channel,prior);
  checkOwned(message,channel,botId,prior.messageId);
  const layout=existingHouseLayout(message);
  if(layout.attachmentId!==initial.attachmentId)throw new HouseFailure('PANEL_LAYOUT','House artwork changed. Nothing edited.');
  if(layout.state==='current')return {message,changed:false};
  let edited;
  try{edited=await message.edit({components:layout.components,allowedMentions:{parse:[]}});}
  catch{throw new HouseFailure('PANEL_EDIT','House edit not confirmed. Run refresh again to verify the same recorded message.');}
  checkOwned(edited,channel,botId,prior.messageId);
  const verified=existingHouseLayout(edited);
  if(verified.state!=='current'||verified.attachmentId!==layout.attachmentId)
    throw new HouseFailure('PANEL_EDIT','Updated House layout or retained artwork not confirmed. Manual review required.');
  return {message:edited,changed:true};
}

function checkOwned(message, channel, botId, expectedId) {
  if (!message || !/^\d{17,20}$/.test(message.id) ||
      (expectedId && message.id !== expectedId) ||
      message.channelId !== channel.id || message.author?.id !== botId || message.webhookId) {
    throw new HouseFailure('OWNERSHIP', 'House panel ownership or identity mismatch.');
  }
}

// Only Discord's explicit Unknown Message response is absence evidence.
export function isMissingPanel(error) {
  return error?.status === 404 && error?.code === 10008;
}

async function fetchRecordedPanel(channel, prior) {
  try { return await channel.messages.fetch({ message: prior.messageId, force: true, cache: false }); }
  catch (error) {
    if (isMissingPanel(error)) throw new HouseFailure('PANEL_MISSING', 'Discord confirms the recorded message is missing. Use owner-authorized recovery.');
    throw new HouseFailure('PANEL_FETCH', 'Cannot retrieve recorded panel. Check Bouncer View Channel and Read Message History permissions. No replacement authorized.');
  }
}

async function proveRecoverable(channel, prior, recoveryId, botId) {
  if (!prior || prior.state !== 'installed' || prior.channelId !== HOUSE_CHANNEL ||
      prior.messageId !== recoveryId || !/^\d{17,20}$/.test(recoveryId)) {
    throw new HouseFailure('RECOVERY_RECORD', 'Recovery requires the exact recorded installed message ID. Pending records cannot be recovered this way.');
  }
  const me = channel.guild?.members?.me;
  const permissions = me && channel.permissionsFor(me);
  if (!me || me.id !== botId || !permissions?.has([
      PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles])) {
    throw new HouseFailure('RECOVERY_PERMISSION', 'Bouncer lacks required channel permissions. Nothing was sent.');
  }
  try {
    await fetchRecordedPanel(channel, prior);
    throw new HouseFailure('PANEL_EXISTS', 'Recorded message still exists. Recovery refused.');
  } catch (error) {
    if (!(error instanceof HouseFailure) || error.code !== 'PANEL_MISSING') throw error;
  }
  // Recovery is deliberately limited to an empty room. Never infer absence from
  // a truncated history or from a client screenshot. No messages are deleted.
  let history;
  try { history = await channel.messages.fetch({ limit: 1, cache: false }); }
  catch { throw new HouseFailure('RECOVERY_HISTORY', 'Cannot inspect House message history. Nothing was sent.'); }
  if (history?.size !== 0) throw new HouseFailure('RECOVERY_HISTORY', 'The House contains messages. Manual review required before replacement.');
}

// Called under the shared panel lock. Persist intent BEFORE Discord send.
// An ambiguous send or write failure leaves a quarantine record, never a blind retry.
export async function publishHouse({ channel, store, botId, actorId, nonce, attachment, recoveryId = null, load = downloadArtwork }) {
  if (channel?.id !== HOUSE_CHANNEL || channel.guildId !== CLUB_GUILD ||
      channel.type !== ChannelType.GuildText) throw new Error('Incorrect destination.');
  const prior = store.get(HOUSE_KEY);
  let message, created = false;
  if (recoveryId !== null) await proveRecoverable(channel, prior, recoveryId, botId);
  if (prior && recoveryId === null) {
    if (prior.channelId !== HOUSE_CHANNEL || prior.state !== 'installed' ||
        !/^\d{17,20}$/.test(prior.messageId)) throw new Error('Install quarantined; manual review required.');
    message = await fetchRecordedPanel(channel, prior);
    checkOwned(message, channel, botId, prior.messageId);
  } else {
    if (!/^\d{17,20}$/.test(nonce) || !/^\d{17,20}$/.test(actorId)) throw new Error('Invalid operation identity.');
    const bytes = await load(attachment);
    if (recoveryId !== null) {
      if (store.get(HOUSE_KEY) !== prior) throw new HouseFailure('RECOVERY_RECORD', 'Installation record changed.');
      await proveRecoverable(channel, prior, recoveryId, botId);
    }
    const pending = { channelId: HOUSE_CHANNEL, state: 'pending', actorId, nonce, artworkSha256: ARTWORK_SHA256, startedAt: new Date().toISOString(),
      ...(recoveryId !== null ? { supersededRecord: prior, recoveryReason: 'discord_unknown_message' } : {}) };
    try { store.set(HOUSE_KEY, pending); }
    catch { throw new HouseFailure('PERSIST_INTENT', 'Could not save installation intent. No panel sent.'); }
    message = await channel.send({ ...buildHouse(bytes), nonce, enforceNonce: true });
    checkOwned(message, channel, botId);
    store.set(HOUSE_KEY, { ...pending, state: 'installed', messageId: message.id, installedAt: new Date().toISOString() });
    created = true;
  }
  // Pinning is independent of publication. Retry pinning on the same owned message only.
  let pinned = Boolean(message.pinned);
  if (!pinned) {
    try { await message.pin('Approved House management panel'); pinned = true; }
    catch { /* installed, pin remains pending */ }
  }
  return { created, pinned, message };
}

export async function verifyHouseStatus({channel,store,botId}){
  const record=store.get(HOUSE_KEY);
  if(!record)return 'House channel verified. No installation record.';
  if(record.state!=='installed'||record.channelId!==HOUSE_CHANNEL||!/^\d{17,20}$/.test(record.messageId))
    throw new HouseFailure('RECORD','House installation record requires manual review.');
  const message=await fetchRecordedPanel(channel,record);
  checkOwned(message,channel,botId,record.messageId);
  const layout=existingHouseLayout(message);
  return 'House panel verified: '+message.url+' (layout: '+layout.state+'; pinned: '+Boolean(message.pinned)+').';
}
export function houseStatus(store) {
  const record = store.get(HOUSE_KEY);
  if (!record) return 'The House is not installed.';
  if (record.state !== 'installed' || record.channelId !== HOUSE_CHANNEL ||
      !/^\d{17,20}$/.test(record.messageId)) return 'The House is quarantined. Manual review required; no automatic resend.';
  return 'Recorded House panel: https://discord.com/channels/' + CLUB_GUILD + '/' + HOUSE_CHANNEL + '/' + record.messageId + ' (message ID: ' + record.messageId + '; run /bouncer house to recheck and pin).';
}
