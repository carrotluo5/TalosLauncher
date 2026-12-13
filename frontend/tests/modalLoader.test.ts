import test from 'node:test';
import assert from 'node:assert/strict';
import { createModuleLoader, warmWhenIdle } from '../src/utils/modalLoader';

test('cold opens and idle warm-up share one read, warm opens need no additional turn', async () => {
  let reads = 0;
  const dialog = () => null;
  const entry = createModuleLoader(async () => { reads++; return dialog; });
  const idle = entry.load();
  assert.equal(entry.current(), undefined);
  assert.equal(entry.load(), idle);
  assert.equal(await idle, dialog);
  assert.equal(entry.current(), dialog);
  assert.equal(await entry.load(), dialog);
  assert.equal(reads, 1);
});

test('a failed preload does not permanently disable its dialog', async () => {
  let reads = 0;
  const entry = createModuleLoader(async () => {
    if (++reads === 1) throw Error('offline');
    return 'content';
  });
  await assert.rejects(entry.load());
  assert.equal(entry.current(), undefined);
  assert.equal(await entry.load(), 'content');
});

test('idle reads wait for a visible document, load separately and stop on cleanup', async () => {
  const events = new EventTarget();
  const doc = Object.assign(events, { hidden: true });
  const idle = new Map<number, () => Promise<void>>();
  let sequence = 0;
  const win = {
    requestIdleCallback: (fn: () => Promise<void>) => { idle.set(++sequence, fn); return sequence; },
    cancelIdleCallback: (id: number) => idle.delete(id),
  };
  Object.assign(globalThis, { window: win, document: doc });
  try {
    const first = createModuleLoader(async () => 'settings');
    const second = createModuleLoader(async () => 'playtime');
    const stop = warmWhenIdle([first, second]);
    assert.equal(idle.size, 0);
    doc.hidden = false;
    events.dispatchEvent(new Event('visibilitychange'));
    assert.equal(idle.size, 1);
    const task = idle.get(1)!;
    idle.delete(1);
    await task();
    assert.equal(first.current(), 'settings');
    assert.equal(second.current(), undefined);
    assert.equal(idle.size, 1);
    stop();
    events.dispatchEvent(new Event('visibilitychange'));
    assert.equal(idle.size, 0);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'document');
  }
});
