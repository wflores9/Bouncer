import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanelLock } from '../src/panel-control.js';

test('lock: operation completes normally', async () => {
  const lock = createPanelLock();

  assert.equal(
    await lock.run(async () => 'completed', () => 'busy'),
    'completed'
  );

  assert.equal(lock.busy, false);
});

test('lock: concurrent operation rejected', async () => {
  const lock = createPanelLock();

  let release;
  const pending = new Promise(resolve => {
    release = resolve;
  });

  const first = lock.run(
    () => pending,
    () => 'busy'
  );

  assert.equal(lock.busy, true);

  let executed = false;

  const second = await lock.run(
    () => {
      executed = true;
    },
    () => 'busy'
  );

  assert.equal(second, 'busy');
  assert.equal(executed, false);

  release('complete');

  assert.equal(await first, 'complete');
  assert.equal(lock.busy, false);
});

test('lock: released after operation failure', async () => {
  const lock = createPanelLock();

  await assert.rejects(
    lock.run(async () => {
      throw new Error('simulated failure');
    }, () => 'busy')
  );

  assert.equal(lock.busy, false);

  assert.equal(
    await lock.run(() => 'recovered', () => 'busy'),
    'recovered'
  );
});
