import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { MessageFlags } from 'discord.js';
import {
  buildHouseCode,
  publishHouseCode,
  HOUSE_ARTICLES,
  HOUSE_CODE_CHANNEL,
} from '../src/house-code.js';

test('house code: native Components V2', () => {
  const panel = buildHouseCode();

  assert.equal(panel.flags, MessageFlags.IsComponentsV2);
  assert.equal(panel.components[0].toJSON().accent_color, 0xD4AF37);
});

test('house code: six approved articles', () => {
  assert.equal(HOUSE_ARTICLES.length, 6);

  const serialized = JSON.stringify(
    buildHouseCode().components
  );

  for (const article of HOUSE_ARTICLES) {
    assert.ok(serialized.includes(article.title));
  }
});

test('house code: artwork exists', () => {
  assert.ok(existsSync(buildHouseCode().files[0].attachment));
});

test('house code: navigation only, no admission controls', () => {
  const serialized = JSON.stringify(
    buildHouseCode().components
  );

  assert.ok(serialized.includes('Report an Issue'));
  assert.ok(serialized.includes('Front Entrance'));
  assert.ok(!serialized.includes('bouncer:gate'));
});

test('house code: mentions disabled', () => {
  assert.deepEqual(buildHouseCode().allowedMentions, {
    parse: [],
  });
});

test('house code: duplicate publication prevented', async () => {
  let saved;
  let sends = 0;

  const message = {
    id: '123',
    author: { id: 'bot' },
  };

  const channel = {
    id: HOUSE_CODE_CHANNEL,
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

  assert.equal((await publishHouseCode(args)).created, true);
  assert.equal((await publishHouseCode(args)).created, false);
  assert.equal(sends, 1);
});

test('house code: persistence failure removes new panel', async () => {
  let deleted = false;

  const channel = {
    id: HOUSE_CODE_CHANNEL,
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
    publishHouseCode({ channel, store, botId: 'bot' })
  );

  assert.equal(deleted, true);
});
