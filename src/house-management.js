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
  for (const t of HOUSE_THREADS) {
    let thread;
    try { thread = await guild.channels.fetch(t.id, { force: true }); }
    catch { throw new HouseFailure('THREAD_FETCH', 'Cannot fetch ' + t.title + ' (' + t.id + '). Check thread access.'); }
    if (thread?.id !== t.id || thread.guildId !== CLUB_GUILD ||
        thread.parentId !== HOUSE_CHANNEL || thread.type !== ChannelType.PublicThread) {
      throw new HouseFailure('THREAD_IDENTITY', t.title + ' (' + t.id + ') is not the approved public thread under The House.');
    }
  }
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

export function buildHouse(bytes) {
  const text = content => new TextDisplayBuilder().setContent(content);
  const separator = () => new SeparatorBuilder().setDivider(true);
  const container = new ContainerBuilder().setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL('attachment://the-house-header.png')
        .setDescription('The Trustline Club — The House')))
    .addTextDisplayComponents(text('# Every House Has a Story.\nBehind the velvet rope lives a world of personalities, music and unforgettable nights.'));
  for (const t of HOUSE_THREADS) {
    container.addSeparatorComponents(separator())
      .addTextDisplayComponents(text('## ' + t.emoji + ' ' + t.title + '\n' + t.copy))
      .addActionRowComponents(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(t.label)
          .setEmoji(t.emoji).setURL('https://discord.com/channels/' + CLUB_GUILD + '/' + t.id)));
  }
  container.addSeparatorComponents(separator())
    .addTextDisplayComponents(text('*Original characters. Original culture.*\n— The Trustline Club'));
  return { flags: MessageFlags.IsComponentsV2, components: [container],
    files: [{ attachment: bytes, name: 'the-house-header.png' }], allowedMentions: { parse: [] } };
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

export function houseStatus(store) {
  const record = store.get(HOUSE_KEY);
  if (!record) return 'The House is not installed.';
  if (record.state !== 'installed' || record.channelId !== HOUSE_CHANNEL ||
      !/^\d{17,20}$/.test(record.messageId)) return 'The House is quarantined. Manual review required; no automatic resend.';
  return 'Recorded House panel: https://discord.com/channels/' + CLUB_GUILD + '/' + HOUSE_CHANNEL + '/' + record.messageId + ' (message ID: ' + record.messageId + '; run /bouncer house to recheck and pin).';
}
