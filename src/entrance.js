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

export function buildEntrance(gate) {
  if (gate?.mode !== 'wallet') {
    throw new Error(
      'Branded entrance requires existing wallet gate mode.'
    );
  }

  const artwork = fileURLToPath(
    new URL('../assets/welcome-header.png', import.meta.url)
  );

  const text = content =>
    new TextDisplayBuilder().setContent(content);

  const separator = () =>
    new SeparatorBuilder().setDivider(true);

  const navigation = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel('House Code')
        .setEmoji('📜')
        .setURL(
          'https://discord.com/channels/1554566356698136657/1554584516612595732'
        ),
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel('Clubhouse')
        .setEmoji('🏙️')
        .setURL('https://trustline-terry.xyz')
    );

  const admission = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId('bouncer:gate')
        .setLabel('Enter the Club')
        .setEmoji('🍸')
        .setStyle(ButtonStyle.Success)
    );

  const container = new ContainerBuilder()
    .setAccentColor(0xD4AF37)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL('attachment://welcome-header.png')
          .setDescription(
            'The Trustline Club — Your Night Starts Here'
          )
      )
    )
    .addTextDisplayComponents(
      text(
        '# Beyond the Velvet Rope\n' +
        "*There's more behind these doors than meets the eye.*"
      )
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## 🍸 THE CLUB FLOOR\n' +
        'Good people. Real conversations. ' +
        'Unforgettable nights.'
      )
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## 🎷 THE HOUSE\n' +
        'Original music, characters and stories.'
      )
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## 📚 THE BACKROOM\n' +
        'Learn the Ledger. Investigate. Build.'
      )
    )
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## 🎮 THE NIGHT SHIFT\n' +
        'Games, Case Files and Club Passport achievements.'
      )
    )
    .addSeparatorComponents(separator())
    .addActionRowComponents(navigation)
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(
      text(
        '## 🚪 THE DOOR\n' +
        'Sign in securely with **Xaman** to enter.\n' +
        'Your wallet must be activated on the XRP Ledger.\n\n' +
        '**Sign-in is never a payment.**\n\n' +
        '**House rules at the rope:**\n' +
        '• Staff will never DM you first.\n' +
        '• Never share your seed, secret numbers or private key.\n' +
        '• No unofficial wallet verification links.\n' +
        '• Only this button or `/wallet link` for wallet sign-in.\n\n' +
        '*Make yourself at home.*\n' +
        '— Terry'
      )
    )
    .addActionRowComponents(admission);

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
    files: [
      {
        attachment: artwork,
        name: 'welcome-header.png',
      }
    ],
    allowedMentions: { parse: [] },
  };
}
