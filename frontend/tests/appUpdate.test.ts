import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppUpdatePanel } from '../src/components/AppUpdatePanel';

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
  assert.match(autoHtml, /镜像优先 · GitHub 兜底/);
  assert.match(autoHtml, /默认优先使用内置加速镜像，失败时自动切换并以 GitHub 直连兜底/);
  assert.match(autoHtml, /aria-pressed="true"[^>]*>自动优选（推荐）<\/button>/);
  assert.doesNotMatch(autoHtml, /<select\b/i);
  assert.doesNotMatch(autoHtml, /backdrop-(?:blur|filter)/i);

  const mirrorHtml = renderToStaticMarkup(
    createElement(AppUpdatePanel, {
      updateMirror: 'edgeone',
      updateMirrors: mirrors,
      onChangeMirror: () => {},
    }),
  );
  assert.match(mirrorHtml, /指定镜像 · GitHub 兜底/);
  assert.match(mirrorHtml, /aria-pressed="true"[^>]*>gh-proxy \(EdgeOne\)<\/button>/);
  assert.match(mirrorHtml, /默认首选，支持更新检查与下载加速/);

  const directHtml = renderToStaticMarkup(
    createElement(AppUpdatePanel, {
      updateMirror: 'direct',
      updateMirrors: mirrors,
      onChangeMirror: () => {},
    }),
  );
  assert.match(directHtml, /GitHub 直连/);
  assert.match(directHtml, /跳过加速镜像，直接连接 GitHub 官方源/);
});
