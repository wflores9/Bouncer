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
export const ARTWORK_SHA256 = 'df42e445355cf11044d4c085d12b04abe9a8176b178d0b38b32c9632ba1275c5';
export const ARTWORK_SIZE = 2751648;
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

export async function validateHouse(guild) {
  if (guild?.id !== CLUB_GUILD) throw new Error('Wrong guild.');
  const channel = await guild.channels.fetch(HOUSE_CHANNEL, { force: true });
  if (channel?.id !== HOUSE_CHANNEL || channel.guildId !== CLUB_GUILD ||
      channel.type !== ChannelType.GuildText) throw new Error('Invalid House channel.');
  for (const t of HOUSE_THREADS) {
    const thread = await guild.channels.fetch(t.id, { force: true });
    if (thread?.id !== t.id || thread.guildId !== CLUB_GUILD ||
        thread.parentId !== HOUSE_CHANNEL || thread.type !== ChannelType.PublicThread) {
      throw new Error('Invalid House thread.');
    }
  }
  return channel;
}

export function approvedArtwork(bytes) {
  return Buffer.isBuffer(bytes) && bytes.length === ARTWORK_SIZE &&
    createHash('sha256').update(bytes).digest('hex') === ARTWORK_SHA256;
}

export async function downloadArtwork(attachment, request = fetch) {
  if (!attachment || attachment.size !== ARTWORK_SIZE ||
      attachment.contentType !== 'image/png' || !/^\d{17,20}$/.test(attachment.id)) {
    throw new Error('Attach the original approved PNG.');
  }
  const u = new URL(attachment.url);
  if (u.origin !== 'https://cdn.discordapp.com' || u.username || u.password ||
      u.hash || !new RegExp('^/(?:attachments|ephemeral-attachments)/\\d{17,20}/' +
        attachment.id + '/[^/]+$').test(u.pathname)) {
    throw new Error('Untrusted artwork source.');
  }
  const response = await request(u.href, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body) throw new Error('Artwork unavailable.');
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > ARTWORK_SIZE) throw new Error('Artwork exceeds approved size.');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = Buffer.concat(chunks);
  if (!approvedArtwork(bytes)) throw new Error('Artwork does not match the approved PNG.');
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
    throw new Error('House panel ownership or identity mismatch.');
  }
}

// Called under the shared panel lock. Persist intent BEFORE Discord send.
// An ambiguous send or write failure leaves a quarantine record, never a blind retry.
export async function publishHouse({ channel, store, botId, actorId, nonce, attachment, load = downloadArtwork }) {
  if (channel?.id !== HOUSE_CHANNEL || channel.guildId !== CLUB_GUILD ||
      channel.type !== ChannelType.GuildText) throw new Error('Incorrect destination.');
  const prior = store.get(HOUSE_KEY);
  let message, created = false;
  if (prior) {
    if (prior.channelId !== HOUSE_CHANNEL || prior.state !== 'installed' ||
        !/^\d{17,20}$/.test(prior.messageId)) throw new Error('Install quarantined; manual review required.');
    message = await channel.messages.fetch({ message: prior.messageId, force: true });
    checkOwned(message, channel, botId, prior.messageId);
  } else {
    if (!/^\d{17,20}$/.test(nonce) || !/^\d{17,20}$/.test(actorId)) throw new Error('Invalid operation identity.');
    const bytes = await load(attachment);
    const pending = { channelId: HOUSE_CHANNEL, state: 'pending', actorId, nonce, artworkSha256: ARTWORK_SHA256, startedAt: new Date().toISOString() };
    store.set(HOUSE_KEY, pending);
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
  return 'Recorded House panel: https://discord.com/channels/' + CLUB_GUILD + '/' + HOUSE_CHANNEL + '/' + record.messageId + ' (run /bouncer house to recheck and pin).';
}
