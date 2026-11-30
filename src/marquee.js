import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
} from 'discord.js';

import { fileURLToPath } from 'node:url';

export const MARQUEE_CHANNEL = '1554584541186883686';

export const MARQUEE_LINKS = Object.freeze({
  x: 'https://x.com/TrustlineTerry',
  telegram: 'https://t.me/TrustlineClub',
  clubhouse: 'https://trustline-terry.xyz',
  entrance: 'https://discord.com/channels/1554566356698136657/1554584504633659443',
});

export function buildMarquee() {
  const artwork = fileURLToPath(
    new URL('../assets/marquee-header.png', import.meta.url)
  );

  const text = content =>
    new TextDisplayBuilder().setContent(content);

  const separator = () =>
    new SeparatorBuilder().setDivider(true);

  const link = (label, emoji, url) =>
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(label)
      .setEmoji(emoji)
      .setURL(url);

  const container = new ContainerBuilder()
    .setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL('attachment://marquee-header.png')
          .setDescription(
            'The Marquee — Official Bulletin of The Trustline Club'
          )
      )
    )
    .addTextDisplayComponents(
      text(
        '# Straight From the House\n' +
        "*The city never sleeps. Neither does the story.*\n\n" +
        'Welcome to the official news desk of The Trustline Club.'
      )
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## 🗞️ HEADLINES\n' +
        'Official announcements and Club developments.'
      )
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## 🎬 RELEASES\n' +
        'Music, comics, games and new content.'
      )
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## 🎙️ EVENTS\n' +
        'X Spaces, special guests and community experiences.'
      )
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## 🏙️ CULTURE\n' +
        'Everything happening across the Trustline universe.'
      )
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## One Club. One Story. Every Platform.\n' +
        'Stay connected wherever you are.\n\n' +
        '*Good stories travel fast.*\n— Terry'
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        link('Official X', '📰', MARQUEE_LINKS.x),
        link('TG Bulletin', '✈️', MARQUEE_LINKS.telegram)
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        link('Clubhouse', '🏙️', MARQUEE_LINKS.clubhouse),
        link('Front Entrance', '🚪', MARQUEE_LINKS.entrance)
      )
    );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
    files: [{
      attachment: artwork,
      name: 'marquee-header.png',
    }],
    allowedMentions: { parse: [] },
  };
}

export async function publishMarquee({
  channel,
  store,
  botId,
}) {
  if (channel.id !== MARQUEE_CHANNEL) {
    throw new Error('Incorrect Marquee destination.');
  }

  const key = 'marqueePanel';
  const existing = store.get(key);

  if (existing) {
    if (existing.channelId !== channel.id) {
      throw new Error('Stored Marquee channel mismatch.');
    }

    const message = await channel.messages.fetch(
      existing.messageId
    );

    if (message.author.id !== botId) {
      throw new Error('Stored panel ownership mismatch.');
    }

    return { message, created: false };
  }

  const message = await channel.send(buildMarquee());

  try {
    store.set(key, {
      channelId: channel.id,
      messageId: message.id,
    });
  } catch (error) {
    await message.delete().catch(() => {});
    throw error;
  }

  return { message, created: true };
}
