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

export const HOUSE_CODE_CHANNEL = '1554584516612595732';

export const HOUSE_ARTICLES = [
  {
    title: 'I. RESPECT THE HOUSE',
    content: 'Treat every member with dignity. No harassment, discrimination or personal attacks.',
  },
  {
    title: 'II. KEEP YOUR WORD',
    content: 'No scams, impersonation, phishing or deliberate deception.',
  },
  {
    title: 'III. PROTECT YOUR KEYS',
    content: 'Your wallet. Your responsibility. Never share private keys, seeds or secret numbers. Staff will never DM you first. Wallet sign-in is never a payment.',
  },
  {
    title: 'IV. NO FALSE PROMISES',
    content: 'No guaranteed returns, misleading financial claims or manipulative promotions.',
  },
  {
    title: 'V. RESPECT THE CRAFT',
    content: 'Respect original artwork, music, characters and intellectual property.',
  },
  {
    title: 'VI. KNOW YOUR ROOM',
    content: "Keep conversations and activities appropriate to each room's purpose.",
  },
];

export function buildHouseCode() {
  const artwork = fileURLToPath(
    new URL('../assets/house-code-header.png', import.meta.url)
  );

  const text = content =>
    new TextDisplayBuilder().setContent(content);

  const separator = () =>
    new SeparatorBuilder().setDivider(true);

  const container = new ContainerBuilder()
    .setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL('attachment://house-code-header.png')
          .setDescription('The Trustline Club — The House Code')
      )
    )
    .addTextDisplayComponents(
      text(
        '# The House Code\n' +
        '*A good reputation opens more doors than money ever will.*'
      )
    );

  for (const article of HOUSE_ARTICLES) {
    container
      .addSeparatorComponents(separator())
      .addTextDisplayComponents(
        text(`## ${article.title}\n${article.content}`)
      );
  }

  container
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text('*Trust is earned. Respect is expected.*\n— Terry')
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setStyle(ButtonStyle.Link)
          .setLabel('Report an Issue')
          .setEmoji('🛡️')
          .setURL(
            'https://discord.com/channels/1554566356698136657/1554585341070020668'
          ),
        new ButtonBuilder()
          .setStyle(ButtonStyle.Link)
          .setLabel('Front Entrance')
          .setEmoji('🚪')
          .setURL(
            'https://discord.com/channels/1554566356698136657/1554584504633659443'
          )
      )
    );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
    files: [{
      attachment: artwork,
      name: 'house-code-header.png',
    }],
    allowedMentions: { parse: [] },
  };
}

export async function publishHouseCode({
  channel,
  store,
  botId,
}) {
  const key = 'houseCodePanel';
  const existing = store.get(key);

  if (existing) {
    if (existing.channelId !== channel.id) {
      throw new Error('Stored House Code channel mismatch.');
    }

    // Fail closed if the previous message cannot be verified.
    const message = await channel.messages.fetch(
      existing.messageId
    );

    if (message.author.id !== botId) {
      throw new Error('Stored panel ownership mismatch.');
    }

    return { message, created: false };
  }

  const message = await channel.send(buildHouseCode());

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
