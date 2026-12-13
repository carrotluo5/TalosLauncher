import assert from 'node:assert/strict';
import test from 'node:test';
import { pollQrSession } from '../src/utils/pollQrSession';

test('QR polling waits for an outstanding request before scheduling the next', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let attempts = 0;
  let ended = 0;
  let resolve;
  const messages: string[] = [];
  const stop = pollQrSession(
    () => { attempts++; return new Promise((done) => { resolve = done; }); },
    (msg) => messages.push(msg),
    () => { ended++; },
  );
  t.mock.timers.tick(10_000);
  assert.equal(attempts, 1);
  resolve({ message: 'waiting' });
  await Promise.resolve();
  t.mock.timers.tick(2200);
  assert.equal(attempts, 2);
  resolve({ message: 'ok', completed: true });
  await Promise.resolve();
  t.mock.timers.tick(10_000);
  assert.deepEqual(messages, ['waiting', 'ok']);
  assert.equal(attempts, 2);
  assert.equal(ended, 1);
  stop();
});

test('leaving QR sign-in discards a delayed response and stops retries', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const stop = pollQrSession(async () => {
    calls++;
    return { message: 'expired', expired: true };
  }, assert.fail, assert.fail);
  t.mock.timers.tick(2200);
  stop();
  await Promise.resolve();
  t.mock.timers.tick(10_000);
  assert.equal(calls, 1);
});
