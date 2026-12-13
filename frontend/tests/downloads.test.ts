import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useLauncherStore } from '../src/store/useLauncherStore';
import { HeroBackdrop } from '../src/components/HeroBackdrop';
import {
  beginGameTask, bindInstallRoot, clearHistory, finishPending, forgetPaused, markPausing,
  queuePayloads, receiveGameProgress, receivePayloadProgress, runningUpdateId, useDownloadTasks,
} from '../src/store/downloadTasks';

const tasks = useDownloadTasks.getState;
const iconName = 'Endfield';
const path = 'D:/Games/Endfield';
const other = 'BiliEndfield';
const progress = {
  iconName, kind: 'update', message: '正在下载', stage: 'Download',
  downloadedBytes: 200, totalBytes: 500, speedBytesPerSec: 200, progressPercent: 40,
  canPause: true, done: false, failed: false, canceled: false,
};
test.beforeEach(() => useDownloadTasks.setState([], true));

test('updates share one record by installation, including newly bound folders and late pause replies', () => {
  const first = beginGameTask('update', iconName, '')!;
  bindInstallRoot(iconName, path);
  receiveGameProgress(progress);
  assert.equal(beginGameTask('update', other, 'd:\\games\\ENDFIELD\\'), undefined);
  assert.equal(tasks().length, 1);
  assert.equal(tasks()[0].canPause, true);
  const pauseId = runningUpdateId(other, path);
  markPausing(pauseId);
  assert.equal(tasks()[0].state, 'pausing');
  receiveGameProgress({ ...progress, done: true, canceled: true, stage: 'Paused', progressPercent: 0 });
  clearHistory();
  assert.equal(tasks()[0].percent, 40);
  assert.equal(tasks()[0].state, 'paused');
  assert.equal(tasks()[0].speed, 0);
  const next = beginGameTask('update', other, path)!;
  markPausing(pauseId);
  finishPending(first, 'completed');
  assert.equal(tasks().length, 1);
  assert.equal(tasks()[0].state, 'running');
  finishPending(next, 'completed');
  assert.equal(tasks()[0].percent, 100);
  clearHistory();
  assert.deepEqual(tasks(), []);
});

test('clear cache removes paused records only at the cleared path', () => {
  beginGameTask('update', iconName, path);
  receiveGameProgress({ ...progress, done: true, stage: 'Paused' });
  forgetPaused('Arknights', 'D:/Games/Arknights');
  assert.equal(tasks().length, 1);
  forgetPaused(other, path);
  assert.equal(tasks().length, 0);
});

test('repair and preload use independent results and ignore late progress and launch events', () => {
  const first = beginGameTask('repair', iconName, path)!;
  const second = beginGameTask('preload', 'Arknights', 'D:/Games/Ark')!;
  receiveGameProgress({ ...progress, kind: 'launch', done: true });
  receiveGameProgress({ ...progress, kind: 'repair', done: true, failed: true, message: '读取失败' });
  receiveGameProgress({ ...progress, kind: 'repair' });
  finishPending(first, 'completed');
  assert.equal(tasks()[1].state, 'failed');
  assert.equal(tasks()[1].message, '读取失败');
  assert.equal(tasks()[0].state, 'running');
  finishPending(second, 'cancelled');
  assert.equal(tasks()[0].state, 'cancelled');
});

test('payload batch tracks queued items and automatic retries without double counting', () => {
  const [first, second] = queuePayloads([iconName, other]);
  const file = { iconName, stage: 'Downloading', currentFile: 'a', totalBytes: 10, downloadedBytes: 5 };
  receivePayloadProgress(file);
  assert.equal(tasks().find(t => t.id === first.id)?.percent, 50);
  assert.equal(tasks().find(t => t.id === second.id)?.state, 'queued');
  receivePayloadProgress({ ...file, stage: 'Completed', done: true });
  receivePayloadProgress({ ...file, iconName: other, stage: 'Cancelled', done: true });
  receivePayloadProgress(file);
  assert.deepEqual(tasks().map(t => t.state), ['cancelled', 'completed']);
  receivePayloadProgress({ ...file, automatic: true, stage: 'Checking' });
  receivePayloadProgress({ ...file, automatic: true, done: true, stage: 'Failed', failed: true, errorMessage: '下载失败' });
  assert.equal(tasks().length, 2);
  assert.equal(tasks()[0].state, 'failed');
  assert.equal(tasks()[0].automatic, true);
  queuePayloads([iconName]);
  assert.equal(tasks().length, 2);
  assert.equal(tasks()[0].automatic, false);
});

test('background mode releases the video without altering the saved preference', () => {
  const state = useLauncherStore.getInitialState();
  const saved = { ...state };
  try {
    Object.assign(state, {
      selectedIconName: iconName,
      settings: { enableVideoBackground: true },
      media: { [iconName]: { isVideoEnabled: true, customVideoUrl: 'local.mp4' } },
    });
    const video = (lowResource: boolean) =>
      renderToStaticMarkup(createElement(HeroBackdrop, { lowResource })).includes('<video');
    assert.equal(video(false), true);
    assert.equal(video(true), false);
    assert.equal(video(false), true);
    assert.equal(state.settings?.enableVideoBackground, true);
  } finally {
    Object.assign(state, saved);
  }
});
