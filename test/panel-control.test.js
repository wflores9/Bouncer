import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLUB_GUILD,
  WELCOME_CHANNEL,
  validEntrance,
  authorizedPanel,
  replacementGate,
  rollbackGate,
} from '../src/panel-control.js';

const gate = Object.freeze({
  mode: 'wallet',
  channelId: WELCOME_CHANNEL,
  roleId: '111111111111111111',
  messageId: '222222222222222222',
});

const newId = '333333333333333333';

const interaction = {
  guildId: CLUB_GUILD,
  channelId: WELCOME_CHANNEL,
  message: { id: gate.messageId },
};

test('panel: existing wallet gate accepted', () => {
  assert.equal(validEntrance(gate), true);
});

test('panel: button-only gate rejected', () => {
  assert.equal(
    validEntrance({ ...gate, mode: 'button' }),
    false
  );
});

test('panel: trustline mode rejected', () => {
  assert.equal(
    validEntrance({ ...gate, mode: 'trustline' }),
    false
  );
});

test('panel: missing gate rejected', () => {
  assert.equal(validEntrance(null), false);
});

test('panel: incorrect channel rejected', () => {
  assert.equal(
    validEntrance({ ...gate, channelId: 'wrong' }),
    false
  );
});

test('panel: missing membership role rejected', () => {
  assert.equal(
    validEntrance({ ...gate, roleId: null }),
    false
  );
});

test('panel: missing message rejected', () => {
  assert.equal(
    validEntrance({ ...gate, messageId: null }),
    false
  );
});

test('panel: active interaction accepted', () => {
  assert.equal(
    authorizedPanel(interaction, gate, CLUB_GUILD),
    true
  );
});

test('panel: foreign guild rejected', () => {
  assert.equal(
    authorizedPanel(
      { ...interaction, guildId: 'wrong' },
      gate, CLUB_GUILD
    ),
    false
  );
});

test('panel: foreign channel rejected', () => {
  assert.equal(
    authorizedPanel(
      { ...interaction, channelId: 'wrong' },
      gate, CLUB_GUILD
    ),
    false
  );
});

test('panel: stale message rejected', () => {
  assert.equal(
    authorizedPanel(
      { ...interaction, message: { id: 'old' } },
      gate, CLUB_GUILD
    ),
    false
  );
});

test('panel: replacement preserves admission settings', () => {
  const next = replacementGate(gate, newId);
  assert.equal(next.mode, gate.mode);
  assert.equal(next.roleId, gate.roleId);
  assert.equal(next.channelId, gate.channelId);
  assert.equal(next.messageId, newId);
  assert.equal(next.previousMessageId, gate.messageId);
  assert.equal(gate.previousMessageId, undefined);
});

test('panel: original interaction rejected after activation', () => {
  const next = replacementGate(gate, newId);
  assert.equal(
    authorizedPanel(interaction, next, CLUB_GUILD),
    false
  );
});

test('panel: replacement interaction accepted', () => {
  const next = replacementGate(gate, newId);
  assert.equal(
    authorizedPanel(
      { ...interaction, message: { id: newId } },
      next, CLUB_GUILD
    ),
    true
  );
});

test('panel: duplicate replacement rejected', () => {
  assert.throws(() =>
    replacementGate(replacementGate(gate, newId), 'other')
  );
});

test('panel: same message replacement rejected', () => {
  assert.throws(() =>
    replacementGate(gate, gate.messageId)
  );
});

test('panel: rollback restores original configuration', () => {
  const restored = rollbackGate(
    replacementGate(gate, newId)
  );
  assert.deepEqual(restored, gate);
});

test('panel: rollback rejects missing previous panel', () => {
  assert.throws(() => rollbackGate(gate));
});

test('panel: replacement rejected after rollback', () => {
  const restored = rollbackGate(
    replacementGate(gate, newId)
  );
  assert.equal(
    authorizedPanel(
      { ...interaction, message: { id: newId } },
      restored, CLUB_GUILD
    ),
    false
  );
});
