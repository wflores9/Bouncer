import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.js';

test('persistent store preserves restricted permissions and reloads', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bouncer-'));
  try {
    const file = path.join(dir, 'state.json');
    const store = new Store(file);
    const gate = { mode: 'wallet', messageId: '123' };

    store.set('gate', gate);

    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(new Store(file).get('gate'), gate);

    store.set('gate', null);
    assert.equal(new Store(file).get('gate'), undefined);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('failed replacement and deactivation retain active gate', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bouncer-'));
  try {
    const file = path.join(dir, 'state.json');
    const store = new Store(file);
    const gate = { mode: 'wallet', messageId: '123' };

    store.set('gate', gate);

    // Force real filesystem write failure.
    fs.mkdirSync(`${file}.tmp`);

    assert.throws(() =>
      store.set('gate', { mode: 'wallet', messageId: '456' })
    );

    assert.equal(store.get('gate'), gate);

    assert.throws(() => store.set('gate', null));

    assert.equal(store.get('gate'), gate);
    assert.deepEqual(new Store(file).get('gate'), gate);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
