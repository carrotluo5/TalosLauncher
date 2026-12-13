import assert from 'node:assert/strict';
import test from 'node:test';
import { centerCrop, createFrost } from '../src/utils/frost';

test('frost texture uses the same centered cover crop for landscape and portrait media', () => {
  for (const [w, h] of [[1920, 1080], [1080, 1920], [1152, 716], [468, 265]]) {
    const crop = centerCrop(w, h, 1152, 716);
    assert.ok(Math.abs(crop.width / crop.height - 1152 / 716) < 1e-9);
    assert.equal(crop.x + crop.width / 2, w / 2);
    assert.equal(crop.y + crop.height / 2, h / 2);
    assert.ok(Math.abs(crop.x) < 1e-9 || Math.abs(crop.y) < 1e-9);
    assert.ok(crop.x >= -1e-9 && crop.y >= -1e-9);
  }
});

test('frost reuses the cover on panel movement and while waiting for a new channel', () => {
  const draws: unknown[] = [];
  let cropX: number | undefined;
  let left = 116;
  const stageBox = { left: 116, top: 12, width: 1152, height: 716 };
  const panel = {
    clientWidth: 60, clientHeight: 216,
    getBoundingClientRect: () => ({ ...stageBox, left, width: 60, height: 216 }),
    getContext: () => ({
      clearRect() { cropX = undefined; },
      drawImage(_source: unknown, x: number) { cropX = x; },
    }),
  };
  const images = [{ getAttribute: () => 'one', complete: true, naturalWidth: 1280, naturalHeight: 720 }];
  const stage = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => stageBox,
    querySelectorAll: () => images,
    querySelector: () => null,
  }) as unknown as HTMLDivElement;
  const canvases: Array<{ width: number; height: number }> = [];
  const doc = Object.assign(new EventTarget(), {
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ clearRect() {}, drawImage(source: unknown) { draws.push(source); } }),
      };
      canvases.push(canvas);
      return canvas;
    },
  });
  class Observer {
    constructor(private callback: () => void) {}
    observe() { this.callback(); }
    disconnect() {}
  }

  const original = { document: globalThis.document, ResizeObserver: globalThis.ResizeObserver };
  Object.assign(globalThis, { document: doc, ResizeObserver: Observer });
  try {
    const frost = createFrost();
    const unregister = frost.register(panel as unknown as HTMLCanvasElement);
    const disconnect = frost.connect(stage, 'one');
    assert.equal(canvases.length, 2);
    for (const canvas of canvases) {
      assert.equal(canvas.width, Math.ceil(1152 / 6) + 16);
      assert.equal(canvas.height, Math.ceil(716 / 6) + 16);
    }
    assert.equal(draws.length, 6);
    assert.equal(draws[0], images[0]);
    assert.equal(cropX, 8);
    left += 90;
    frost.repaint();
    assert.equal(cropX, 23);
    assert.equal(draws.length, 6, 'reuse the blurred texture without sampling again');
    disconnect();
    images.push({ ...images[0], getAttribute: () => 'two', complete: false });
    const stop = frost.connect(stage, 'two');
    assert.equal(cropX, 23, 'keep the previous crop through the switch');
    images[1].complete = true;
    stage.dispatchEvent(new Event('load'));
    assert.equal(draws.length, 12);
    assert.equal(draws[6], images[1]);
    stop();
    frost.clear();
    assert.equal(cropX, undefined);
    stage.dispatchEvent(new Event('load'));
    doc.dispatchEvent(new Event('visibilitychange'));
    assert.equal(draws.length, 12, 'no sampling after disconnect');
    unregister();
  } finally {
    Object.assign(globalThis, original);
  }
});
