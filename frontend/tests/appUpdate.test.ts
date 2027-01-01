import assert from 'node:assert/strict';
import test from 'node:test';
import { UpdateAvailablePill } from '@launcher-kit/ui';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppUpdatePanel } from '../src/components/AppUpdatePanel';
import { useLauncherStore } from '../src/store/useLauncherStore';

const mirrors = [
  { id: 'auto', name: '自动优选（推荐）', description: '默认优先使用内置加速镜像，失败时自动切换并以 GitHub 直连兜底' },
  { id: 'edgeone', name: 'gh-proxy (EdgeOne)', description: '默认首选，支持更新检查与下载加速' },
  { id: 'direct', name: '仅 GitHub 直连', description: '跳过加速镜像，直接连接 GitHub 官方源' },
];

test('AppUpdatePanel renders mirror pills without native select or backdrop blur', () => {
  const autoHtml = renderToStaticMarkup(
    createElement(AppUpdatePanel, {
      updateMirror: 'auto',
      updateMirrors: mirrors,
      onChangeMirror: () => {},
    }),
  );
  assert.match(autoHtml, /默认优先使用内置加速镜像，失败时自动切换并以 GitHub 直连兜底/);
  assert.match(autoHtml, /aria-pressed="true"[^>]*>自动优选（推荐）<\/button>/);
  assert.match(autoHtml, /指定镜像节点（1）/);
  assert.doesNotMatch(autoHtml, /gh-proxy \(EdgeOne\)/);
  assert.doesNotMatch(autoHtml, /<select\b/i);
  assert.doesNotMatch(autoHtml, /backdrop-(?:blur|filter)/i);

  const mirrorHtml = renderToStaticMarkup(
    createElement(AppUpdatePanel, {
      updateMirror: 'edgeone',
      updateMirrors: mirrors,
      onChangeMirror: () => {},
    }),
  );
  assert.match(mirrorHtml, /收起镜像节点/);
  assert.match(mirrorHtml, /aria-pressed="true"[^>]*>gh-proxy \(EdgeOne\)<\/button>/);
  assert.match(mirrorHtml, /默认首选，支持更新检查与下载加速/);

  const directHtml = renderToStaticMarkup(
    createElement(AppUpdatePanel, {
      updateMirror: 'direct',
      updateMirrors: mirrors,
      onChangeMirror: () => {},
    }),
  );
  assert.match(directHtml, /aria-pressed="true"[^>]*>仅 GitHub 直连<\/button>/);
  assert.match(directHtml, /跳过加速镜像，直接连接 GitHub 官方源/);
});

test('AppUpdatePanel displays pre-populated availableUpdate from store', () => {
  const initial = useLauncherStore.getInitialState();
  const prev = initial.availableUpdate;
  try {
    initial.availableUpdate = {
      currentVersion: '0.4.0',
      latestVersion: '0.5.0',
      available: true,
      releaseUrl: 'https://github.com/example/releases/tag/v0.5.0',
      downloadBytes: 2 * 1024 * 1024,
      sourceName: 'GitHub',
    };
    const html = renderToStaticMarkup(
      createElement(AppUpdatePanel, {
        updateMirror: 'auto',
        updateMirrors: mirrors,
        onChangeMirror: () => {},
      }),
    );
    assert.match(html, /发现新版本 v0\.5\.0/);
    assert.match(html, /立即更新/);
    assert.match(html, /更新日志/);
  } finally {
    initial.availableUpdate = prev;
  }
});

test('UpdateAvailablePill renders version badge without backdrop blur', () => {
  const html = renderToStaticMarkup(
    createElement(UpdateAvailablePill, {
      version: '0.5.0',
      onClick: () => {},
    }),
  );
  assert.match(html, /data-testid="update-available-pill"/);
  assert.match(html, /新版本 v0\.5\.0/);
  assert.doesNotMatch(html, /backdrop-(?:blur|filter)/i);
});
