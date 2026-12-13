import { useEffect, useState, type ComponentType } from 'react';
import { AnimatePresence, useIsPresent } from 'framer-motion';
import { useLauncherStore, type ModalKind } from '../../store/useLauncherStore';
import { ModalBackdrop, ModalShell } from './ModalShell';
import { MigrationBannerModal } from './MigrationBannerModal';
import { MissingPayloadModal } from './MissingPayloadModal';
import { PayloadOnboardingModal } from './PayloadOnboardingModal';
import { createModuleLoader, warmWhenIdle } from '../../utils/modalLoader';

function DeferredDialog({ resource }: { resource: ReturnType<typeof createModuleLoader<ComponentType>> }) {
  const [Dialog, setDialog] = useState(() => resource.current());
  const [failed, setFailed] = useState(false);
  const close = useLauncherStore((s) => s.closeModal);
  const present = useIsPresent();
  useEffect(() => {
    if (Dialog || !present) return;
    let active = true;
    resource.load().then(
      (component) => { if (active) setDialog(() => component); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [resource, Dialog, present]);

  if (Dialog) return <Dialog />;
  if (failed) {
    return (
      <ModalShell title="无法打开窗口" onClose={close} widthClass="w-[440px]">
        <p className="text-sm text-zinc-300">组件加载失败。请关闭窗口后重试。</p>
      </ModalShell>
    );
  }
  return (
    <div className="dialog-pending absolute inset-0 grid place-items-center" role="status">
      <button type="button" className="rounded-xl bg-[#202127] px-5 py-3 text-sm text-zinc-100" onClick={close}>
        正在加载…　取消
      </button>
    </div>
  );
}

const deferred = {
  globalSettings: createModuleLoader(async () => (await import('./GlobalSettingsModal')).GlobalSettingsModal),
  playtime: createModuleLoader(async () => (await import('./PlaytimeModal')).PlaytimeModal),
  downloads: createModuleLoader(async () => (await import('./DownloadsModal')).DownloadsModal),
  gameSettings: createModuleLoader(async () => (await import('./GameSettingsModal')).GameSettingsModal),
  addGame: createModuleLoader(async () => (await import('./AddGameModal')).AddGameModal),
  manageTools: createModuleLoader(async () => (await import('./ManageToolsModal')).ManageToolsModal),
  accounts: createModuleLoader(async () => (await import('./AccountManagerModal')).AccountManagerModal),
  signHub: createModuleLoader(async () => (await import('./SignHubModal')).SignHubModal),
};

const startup = {
  migrationPrompt: MigrationBannerModal,
  missingPayload: MissingPayloadModal,
  payloadOnboarding: PayloadOnboardingModal,
};

function DialogContent({ kind, unavailable }: { kind: NonNullable<ModalKind>; unavailable: string }) {
  const close = useLauncherStore((s) => s.closeModal);
  if (unavailable) {
    return (
      <ModalShell title="暂时无法打开" onClose={close} widthClass="w-[440px]">
        <p className="text-sm text-zinc-300">{unavailable}</p>
      </ModalShell>
    );
  }
  if (kind === 'migrationPrompt' || kind === 'missingPayload' || kind === 'payloadOnboarding') {
    const Dialog = startup[kind];
    return <Dialog />;
  }
  return <DeferredDialog resource={deferred[kind]} />;
}

export function bindModalEscape(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  close: () => void,
) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    close();
  };
  target.addEventListener('keydown', onKeyDown);
  return () => target.removeEventListener('keydown', onKeyDown);
}

export function ModalHost({ warm }: { warm: boolean }) {
  const modal = useLauncherStore((s) => s.modal);
  const closeModal = useLauncherStore((s) => s.closeModal);

  // A tray command can arrive before bootstrap succeeds. Never leave an inert
  // launcher behind a backdrop with no way to close it.
  const unavailable = useLauncherStore((s) => {
    const kind = s.modal;
    if (kind === 'globalSettings' && !s.settings) {
      return s.bootError ? '初始化失败，请关闭窗口后重试初始化。' : '正在读取设置，请稍候。';
    }
    if ((kind === 'accounts' || kind === 'gameSettings' || kind === 'manageTools') &&
        !s.games.some((game) => game.iconName === s.selectedIconName)) return '请先选择游戏渠道。';
    if (kind === 'migrationPrompt' && !s.migration) return '未找到可迁移的数据。';
    if (kind === 'missingPayload' && !s.missingPayloadPrompt) return '当前没有待补齐的切服资源。';
    return '';
  });

  // Only load local code. Mounting a hidden dialog would run its effects and start RPCs.
  useEffect(() => {
    if (warm) return warmWhenIdle(Object.values(deferred));
  }, [warm]);

  useEffect(() => {
    if (modal) return bindModalEscape(window, closeModal);
  }, [modal, closeModal]);

  // Keep a single stable layer through page changes. A cold import must never
  // defer the first dimmed frame or leave the launcher controls clickable.
  return (
    <AnimatePresence>
      {modal && (
        <div key="overlay" className="absolute inset-0 z-50">
          <ModalBackdrop />
          <DialogContent key={modal} kind={modal} unavailable={unavailable} />
        </div>
      )}
    </AnimatePresence>
  );
}
