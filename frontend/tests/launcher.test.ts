import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameDataPanel } from '../src/components/GameDataPanel';
import { HeroBackdrop } from '../src/components/HeroBackdrop';
import { bindModalEscape } from '@launcher-kit/ui';
import { ModalHost } from '../src/components/modals/ModalHost';
import { useLauncherStore as store } from '../src/store/useLauncherStore';
import { createPayloadTabRefresh, migrationLoadPath, readSettingsTab } from '../src/store/settingsTabs';
import { rpc } from '../src/bridge/client';

const iconName = 'Arknights';
const settings = { showGameData: true, enableVideoBackground: true };
const game = { iconName, supportsAccountSwitch: true, accountSwitchEnabled: true };
const status = { iconName, state: 'ready', playtimeText: '1.0h' };
const media = { iconName, customVideoUrl: 'test.mp4', isVideoEnabled: true };
const dashboard = { iconName, visible: true, expanded: false, playtimeSummary: '1.0h' };
const accounts = { iconName, accounts: [] };
const boot = {
  selectedIconName: iconName, games: [game], channels: [], settings, payloads: [],
  selectedGameData: { status, media, dashboard, accounts },
};
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const state = store.getState;
const calls: string[] = [];
const responses = new Map<string, unknown>([
  ['app.getBootState', boot], ['games.getStatus', status], ['media.getCached', media],
  ['games.refreshStatus', status], ['media.refresh', media], ['dashboard.get', dashboard],
  ['accounts.getState', accounts],
]);
let receive: (message: unknown) => void;
function push(event: string, payload: unknown) {
  receive({ data: { event, payload } });
}

const bridge = {
  addEventListener(_type: string, listener: typeof receive) { receive = listener; },
  postMessage({ id, method }: { id: string; method: string }) {
    calls.push(method);
    const data = responses.get(method);
    if (data === 'pending') return;
    if (data instanceof Error) receive({ data: { id, ok: false, error: data.message } });
    else receive({ data: { id, ok: true, data: data ?? {} } });
  },
};
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { chrome: { webview: bridge } }),
  document: { documentElement: { style: { setProperty() {} } } },
});

// Server rendering uses Zustand's initial snapshot. Mirror this test's current
// state only while rendering, without replacing the React or store hooks.
function render(component: typeof HeroBackdrop | typeof GameDataPanel) {
  const initial = store.getInitialState();
  const saved = { ...initial };
  try {
    Object.assign(initial, state());
    return renderToStaticMarkup(createElement(component));
  } finally {
    Object.assign(initial, saved);
  }
}

test('a tray command with missing startup data always leaves the overlay dismissible', () => {
  const original = state();
  try {
    store.setState({ bootError: 'offline', settings: null, games: [] });
    for (const modal of ['globalSettings', 'accounts', 'gameSettings', 'manageTools', 'missingPayload', 'migrationPrompt'] as const) {
      state().openModal(modal);
      const html = render(() => createElement(ModalHost, { warm: false }));
      assert.equal(html.match(/data-testid="modal-backdrop"/g)?.length, 1);
      assert.match(html, /data-testid="modal-close-button"/);
      state().closeModal();
      assert.equal(render(() => createElement(ModalHost, { warm: false })), '');
    }
  } finally {
    store.setState(original);
  }
});

test('boot can retry, shares concurrent requests and skips redundant local reads', async () => {
  responses.set('app.getBootState', new Error('boot offline'));
  await state().bootstrap();
  assert.equal(state().bootError, 'boot offline');
  responses.set('app.getBootState', boot);
  calls.length = 0;
  await Promise.all([state().bootstrap(), state().bootstrap()]);
  await tick();
  assert.equal(state().bootError, '');
  assert.equal(state().accounts[iconName], accounts);
  assert.deepEqual([...calls].sort(), [
    'app.getBootState', 'games.refreshStatus', 'media.refresh', 'sign.getSkport', 'sign.getSkyland',
  ]);
  calls.length = 0;
  await state().selectGame(iconName);
  assert.deepEqual(calls, []);
  await state().refreshMedia(iconName, true);
  assert.deepEqual(calls, ['media.refresh']);
});

test('status events change the playtime pill independently of the dashboard', async () => {
  await state().bootstrap();
  push('game:statusChanged', { ...status, playtimeText: '2.0h' });
  assert.match(render(GameDataPanel), /2\.0h/);
  assert.doesNotMatch(render(GameDataPanel), /1\.0h/);
});

test('the data dropdown follows clicks before persistence, ignores stale events and rolls back on error', async (t) => {
  await state().bootstrap();
  responses.set('dashboard.setExpanded', { ...dashboard, expanded: true });
  const opening = state().setDashboardExpanded(iconName, true);
  assert.match(render(GameDataPanel), /aria-expanded="true"/);
  push('dashboard:updated', { ...dashboard, expanded: false });
  assert.match(render(GameDataPanel), /aria-expanded="true"/);
  await opening;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  responses.set('dashboard.setExpanded', new Error('save failed'));
  const closing = state().setDashboardExpanded(iconName, false);
  assert.match(render(GameDataPanel), /aria-expanded="false"/);
  await closing;
  assert.match(render(GameDataPanel), /aria-expanded="true"/);
  responses.set('dashboard.setExpanded', dashboard);
  await state().setDashboardExpanded(iconName, false);
});

test('video switch immediately unmounts and restores playback without a network fetch', async () => {
  await state().bootstrap();
  calls.length = 0;
  assert.match(render(HeroBackdrop), /<video/);
  for (const enableVideoBackground of [false, true]) {
    responses.set('settings.update', { ...settings, enableVideoBackground });
    await state().updateSettings({ enableVideoBackground });
    assert.equal(render(HeroBackdrop).includes('<video'), enableVideoBackground);
  }
  assert.deepEqual(calls, ['settings.update', 'settings.update']);
});

test('payload results replace progress exactly once, even with duplicate terminal events', async () => {
  await state().bootstrap();
  const failed = { iconName, failed: true, done: true, stage: 'Failed' };
  const batch = { profiles: [{ iconName }], results: [failed] };
  responses.set('payloads.update', batch);
  calls.length = 0;
  const request = state().updatePayloads([iconName]);
  push('payload:progress', failed);
  push('payload:progress', failed);
  await assert.rejects(state().updatePayloads([iconName]));
  assert.equal(await request, batch);
  push('payload:progress', { iconName, done: false });
  assert.equal(state().payloadUpdating, false);
  assert.equal(state().payloadProgress[iconName], failed);
  assert.deepEqual(calls, ['payloads.update']);
  responses.set('payloads.update', new Error('broken connection'));
  const retry = state().updatePayloads([iconName]);
  push('payload:progress', { iconName, done: false });
  await assert.rejects(retry);
  assert.equal(state().payloadUpdating, false);
  assert.equal(state().payloadProgress[iconName], failed);
});

test('automatic checks replace old failures and keep their progress across a late manual reply', async () => {
  await state().bootstrap();
  const failed = { iconName, failed: true, done: true, stage: 'Failed' };
  const checking = { iconName, automatic: true, stage: 'Checking', done: false };
  responses.set('payloads.update', { profiles: [{ iconName }], results: [failed] });
  responses.set('payloads.list', [{ iconName, directoryExists: true }]);
  calls.length = 0;
  const manual = state().updatePayloads([iconName]);
  push('payload:progress', failed);
  push('payload:progress', checking);
  await manual;
  assert.equal(state().payloadProgress[iconName], checking);
  assert.equal(state().payloadUpdating, false);
  await assert.rejects(state().updatePayloads([iconName]));
  await assert.rejects(state().importPayloadsFromDir('fixture'));
  push('payload:progress', { ...checking, stage: 'Completed', done: true, failed: false });
  await tick();
  assert.equal(state().payloadProgress[iconName].failed, false);
  assert.equal(state().payloads[0].directoryExists, true);
  assert.deepEqual(calls, ['payloads.update', 'payloads.list']);
});

test('refreshing unchanged profiles preserves integrity checks until that channel changes', async () => {
  await state().bootstrap();
  const profile = { iconName, directoryExists: false };
  responses.set('payloads.list', [profile]);
  await state().loadPayloads();
  const first = state().payloads[0];
  responses.set('payloads.list', [{ ...profile }]);
  await state().loadPayloads();
  assert.equal(state().payloads[0], first);
  await state().loadPayloads(iconName);
  const invalidated = state().payloads[0];
  assert.notEqual(invalidated, first);
  responses.set('payloads.list', [{ ...profile, directoryExists: true }]);
  await state().loadPayloads();
  assert.notEqual(state().payloads[0], invalidated);
});

test('migration detection respects typed and deliberately cleared paths and expires on tab exit', async () => {
  const original = state();
  try {
    const detected = { detectedLoadPath: 'detected' };
    responses.set('migration.detect', detected);
    calls.length = 0;
    state().openModal('globalSettings', 'migration');
    readSettingsTab('migration', assert.fail);
    const edits = ['chosen', ''];
    await tick();
    assert.equal(migrationLoadPath(undefined, state().migration), 'detected');
    for (const edit of edits) assert.equal(migrationLoadPath(edit, state().migration), edit);
    assert.deepEqual(calls, ['migration.detect']);

    responses.set('migration.detect', { detectedLoadPath: 'stale' });
    for (const leave of [() => state().closeModal(), () => state().openModal('globalSettings', 'general')]) {
      readSettingsTab('migration', assert.fail);
      leave();
      state().openModal('globalSettings', 'migration');
      await tick();
      assert.equal(state().migration, detected);
    }
    readSettingsTab('migration', assert.fail);
    store.setState({ migration: null });
    await tick();
    assert.equal(state().migration, null);
    responses.set('migration.detect', new Error('stale'));
    readSettingsTab('migration', assert.fail)?.();
    await tick();
    assert.equal(state().toasts, original.toasts);
  } finally {
    store.setState(original);
  }
});

test('a busy payload tab waits for idle and skips a read if an update already supplied the list', async () => {
  const refresh = createPayloadTabRefresh();
  responses.set('payloads.list', [{ iconName }]);
  calls.length = 0;
  refresh(true, true);
  assert.deepEqual(calls, []);
  refresh(true, false);
  await tick();
  refresh(true, true);
  refresh(true, false);
  assert.deepEqual(calls, ['payloads.list']);
  refresh(false, false);
  responses.set('payloads.update', { profiles: [{ iconName }], results: [] });
  const manual = state().updatePayloads([iconName]);
  refresh(true, state().payloadUpdating);
  await manual;
  refresh(true, state().payloadUpdating);
  assert.deepEqual(calls, ['payloads.list', 'payloads.update']);
  refresh(false, false);
  refresh(true, true);
  refresh(false, false);
  assert.equal(calls.length, 2);
});

test('tab reads share an automatic refresh and an older read cannot hide newer profiles', async () => {
  await state().bootstrap();
  const refresh = createPayloadTabRefresh();
  calls.length = 0;
  responses.set('payloads.list', [{ iconName, directoryExists: false }]);
  const stale = state().loadPayloads();
  const checking = { iconName, automatic: true, stage: 'Checking', done: false };
  push('payload:progress', checking);
  refresh(true, true);
  responses.set('payloads.list', [{ iconName, directoryExists: true }]);
  push('payload:progress', { ...checking, stage: 'Completed', done: true });
  refresh(true, false);
  await stale;
  await tick();
  assert.equal(state().payloads[0].directoryExists, true);
  assert.deepEqual(calls, ['payloads.list', 'payloads.list']);
});

test('rapid channel changes deduplicate background fetches but recheck live accounts', async () => {
  await state().bootstrap();
  await tick();
  const other = 'BiliArknights';
  calls.length = 0;
  await Promise.all([state().selectGame(other), state().selectGame(other)]);
  await tick();
  await state().selectGame(iconName);
  await state().selectGame(other);
  await tick();
  const count = (method: string) => calls.filter((m) => m === method).length;
  assert.equal(state().selectedIconName, other);
  assert.equal(count('games.select'), 3);
  assert.equal(count('accounts.getState'), 3);
  assert.equal(count('games.getStatus'), 3);
  assert.equal(count('media.getCached'), 1);
  assert.equal(count('games.refreshStatus'), 1);
  assert.equal(count('media.refresh'), 1);
  await state().selectGame(iconName);
});

test('a late response cannot overwrite a newer live status', async () => {
  await state().bootstrap();
  const refresh = state().refreshStatus(iconName);
  push('game:statusChanged', { ...status, state: 'downloading', progressPercent: 35 });
  await refresh;
  assert.equal(state().statuses[iconName].state, 'downloading');
  assert.equal(state().statuses[iconName].progressPercent, 35);
});

test('optional module failures do not block startup or bypass account validation', async (t) => {
  store.setState({ booted: false });
  responses.set('app.getBootState', { ...boot, selectedGameData: null });
  responses.set('dashboard.get', new Error('dashboard unavailable'));
  responses.set('accounts.getState', new Error('accounts unavailable'));
  responses.set('sign.getSkyland', new Error('offline'));
  responses.set('sign.getSkport', { tokenCount: 2 });
  calls.length = 0;
  await state().bootstrap();
  await tick();
  assert.equal(state().bootError, '');
  assert.equal(state().statuses[iconName].state, 'ready');
  assert.ok(state().media[iconName]);
  assert.match(render(GameDataPanel), /1\.0h/);
  assert.match(render(GameDataPanel), /重新加载游戏数据面板/);
  assert.equal(state().skportState?.tokenCount, 2);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await state().launchGame(iconName);
  assert.equal(calls.filter((method) => method === 'accounts.getState').length, 2);
  assert.ok(!calls.includes('games.launch'));
  assert.equal(state().launchBusy[iconName], false);
  assert.equal(state().toasts.at(-1)?.kind, 'error');
});

test('RPC timeout releases a missing response while a download remains pending', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  responses.set('games.list', 'pending');
  responses.set('payloads.update', 'pending');
  const fast = assert.rejects(rpc('games.list'), { code: 'RPC_TIMEOUT' });
  let expired = false;
  const slow = assert.rejects(rpc('payloads.update'), { code: 'RPC_TIMEOUT' }).then(() => { expired = true; });
  t.mock.timers.tick(30_000);
  await fast;
  assert.equal(expired, false);
  t.mock.timers.tick(24 * 60 * 60_000);
  await slow;
  assert.ok(expired);
  responses.set('games.list', []);
  assert.deepEqual(await rpc('games.list'), []);
});

test('bindModalEscape closes on Escape unless composing, prevented, or detached', () => {
  const target = new EventTarget();
  let closed = 0;
  const detach = bindModalEscape(target as unknown as Window, () => { closed++; });

  const key = (init: { key: string; isComposing?: boolean; defaultPrevented?: boolean }) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), {
      key: init.key,
      isComposing: Boolean(init.isComposing),
    });
    if (init.defaultPrevented) event.preventDefault();
    target.dispatchEvent(event);
    return event;
  };

  assert.equal(key({ key: 'Enter' }).defaultPrevented, false);
  assert.equal(key({ key: 'Escape', isComposing: true }).defaultPrevented, false);
  key({ key: 'Escape', defaultPrevented: true });
  assert.equal(closed, 0);

  const closing = key({ key: 'Escape' });
  assert.equal(closing.defaultPrevented, true);
  assert.equal(closed, 1);

  detach();
  assert.equal(key({ key: 'Escape' }).defaultPrevented, false);
  assert.equal(closed, 1);
});
