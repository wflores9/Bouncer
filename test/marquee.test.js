import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { MessageFlags } from 'discord.js';

import {
  buildMarquee,
  publishMarquee,
  MARQUEE_CHANNEL,
  MARQUEE_LINKS,
} from '../src/marquee.js';

test('marquee: native Components V2 and gold accent', () => {
  const panel = buildMarquee();
  assert.equal(panel.flags, MessageFlags.IsComponentsV2);
  assert.equal(
    panel.components[0].toJSON().accent_color,
    0xD4AF37
  );
});

test('marquee: approved artwork exists', () => {
  assert.ok(
    existsSync(buildMarquee().files[0].attachment)
  );
});

test('marquee: all four navigation destinations', () => {
  const serialized = JSON.stringify(
    buildMarquee().components
  );

  for (const url of Object.values(MARQUEE_LINKS)) {
    assert.ok(serialized.includes(url));
  }
});

test('marquee: exact official social destinations', () => {
  assert.equal(
    MARQUEE_LINKS.x,
    'https://x.com/TrustlineTerry'
  );

  assert.equal(
    MARQUEE_LINKS.telegram,
    'https://t.me/TrustlineClub'
  );
});

test('marquee: mentions disabled', () => {
  assert.deepEqual(
    buildMarquee().allowedMentions,
    { parse: [] }
  );
});

test('marquee: no admission controls', () => {
  assert.ok(
    !JSON.stringify(buildMarquee().components)
      .includes('bouncer:gate')
  );
});

test('marquee: duplicate publication prevented', async () => {
  let saved;
  let sends = 0;

  const message = {
    id: '123',
    author: { id: 'bot' },
  };

  const channel = {
    id: MARQUEE_CHANNEL,
    send: async () => {
      sends++;
      return message;
    },
    messages: {
      fetch: async () => message,
    },
  };

  const store = {
    get: () => saved,
    set: (_, value) => { saved = value; },
  };

  const args = { channel, store, botId: 'bot' };

  assert.equal((await publishMarquee(args)).created, true);
  assert.equal((await publishMarquee(args)).created, false);
  assert.equal(sends, 1);
});

test('marquee: incorrect destination rejected', async () => {
  await assert.rejects(
    publishMarquee({
      channel: { id: 'wrong-channel' },
      store: {},
      botId: 'bot',
    }),
    /Incorrect Marquee destination/
  );
});

test('marquee: persistence failure removes new panel', async () => {
  let deleted = false;

  const channel = {
    id: MARQUEE_CHANNEL,
    send: async () => ({
      id: '123',
      delete: async () => { deleted = true; },
    }),
  };

  const store = {
    get: () => undefined,
    set: () => { throw new Error('Disk failure'); },
  };

  await assert.rejects(
    publishMarquee({ channel, store, botId: 'bot' })
  );

  assert.equal(deleted, true);
});
