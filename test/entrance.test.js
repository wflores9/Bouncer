import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildEntrance } from '../src/entrance.js';

function panelData() {
  const panel = buildEntrance({ mode: 'wallet' });
  return {
    panel,
    data: panel.components.map(c => c.toJSON())
  };
}

function flatten(items) {
  return items.flatMap(item => [
    item,
    ...flatten(item.components ?? [])
  ]);
}

test('entrance: Components V2 enabled', () => {
  assert.equal(panelData().panel.flags, 32768);
});

test('entrance: approved gold accent', () => {
  assert.equal(panelData().data[0].accent_color, 0xD4AF37);
});

test('entrance: original admission identifier preserved', () => {
  const buttons = flatten(panelData().data)
    .filter(c => c.type === 2 && c.custom_id);

  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].custom_id, 'bouncer:gate');
  assert.equal(buttons[0].label, 'Enter the Club');
  assert.equal(buttons[0].style, 3);
});

test('entrance: only approved public navigation', () => {
  const links = flatten(panelData().data)
    .filter(c => c.type === 2 && c.url)
    .map(c => c.url);

  assert.deepEqual(links, [
    'https://discord.com/channels/1554566356698136657/1554584516612595732',
    'https://trustline-terry.xyz'
  ]);
});

test('entrance: rejects weaker admission modes', () => {
  for (const mode of ['button', 'trustline', undefined]) {
    assert.throws(() => buildEntrance({ mode }));
  }
  assert.throws(() => buildEntrance(null));
});

test('entrance: wallet security instructions retained', () => {
  const body = JSON.stringify(panelData().data);

  for (const phrase of [
    'Xaman',
    'activated on the XRP Ledger',
    'Sign-in is never a payment',
    'Staff will never DM you first',
    'private key',
    '/wallet link'
  ]) {
    assert.ok(body.includes(phrase), phrase);
  }
});

test('entrance: approved artwork is a PNG', () => {
  const { panel } = panelData();
  const bytes = readFileSync(panel.files[0].attachment);

  assert.equal(panel.files[0].name, 'welcome-header.png');
  assert.equal(
    bytes.subarray(0, 8).toString('hex'),
    '89504e470d0a1a0a'
  );
});

test('entrance: mentions disabled', () => {
  assert.deepEqual(
    panelData().panel.allowedMentions,
    { parse: [] }
  );
});
