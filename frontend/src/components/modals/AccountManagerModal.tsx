import { useState } from 'react';
import { AccountAddBar, AccountSlotRow, type AccountSlotBadge } from '@launcher-kit/ui';
import { rpc } from '../../bridge/client';
import { useLauncherStore } from '../../store/useLauncherStore';
import { ModalShell } from './ModalShell';

export function AccountManagerModal() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const accountsMap = useLauncherStore((s) => s.accounts);
  const loadAccounts = useLauncherStore((s) => s.loadAccounts);
  const setDefaultAccount = useLauncherStore((s) => s.setDefaultAccount);
  const pushToast = useLauncherStore((s) => s.pushToast);
  const closeModal = useLauncherStore((s) => s.closeModal);

  const game = games.find((g) => g.iconName === selectedIconName);
  const accState = accountsMap[selectedIconName];

  const [newRemark, setNewRemark] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isSettingDefault, setIsSettingDefault] = useState(false);

  if (!game) return null;

  const showError = (error: unknown) =>
    pushToast('error', error instanceof Error ? error.message : String(error));

  const handleAdd = async () => {
    const trimmed = newRemark.trim();
    if (!trimmed) return;
    try {
      await rpc('accounts.add', { iconName: game.iconName, remark: trimmed });
      setNewRemark('');
      await loadAccounts(game.iconName);
    } catch (err) {
      showError(err);
    }
  };

  const handleBackup = async (id: string, remark: string) => {
    setBusyId(id);
    try {
      await rpc('accounts.backup', { iconName: game.iconName, accountId: id });
      await loadAccounts(game.iconName);
      pushToast('success', `已保存当前登录态到账号「${remark}」。`);
    } catch (err) {
      showError(err);
    } finally {
      setBusyId(null);
    }
  };

  const handleSetDefault = async (id: string, remark?: string) => {
    if (isSettingDefault) return;
    const apply = remark !== undefined;
    setIsSettingDefault(true);
    try {
      await setDefaultAccount(game.iconName, id, apply);
      if (apply) pushToast('success', `已切换为「${remark}」并设为默认账号。`);
    } catch (err) {
      showError(err);
    } finally {
      setIsSettingDefault(false);
    }
  };

  const handleRenameSubmit = async (id: string) => {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    await rpc('accounts.rename', {
      iconName: game.iconName,
      accountId: id,
      remark: trimmed,
    });
    setEditingId(null);
    await loadAccounts(game.iconName);
  };

  return (
    <ModalShell
      title={`多账号无感切换 — ${game.displayName}`}
      subtitle={
        accState?.sdkIdentified
          ? '已识别本地 SDK 登录缓存目录，可直接记录或切换账号快照'
          : '首次使用请先通过本启动器启动游戏并登录一次，以便自动绑定 SDK 目录'
      }
      widthClass="w-[820px]"
      onClose={closeModal}
    >
      <div className="flex flex-col gap-4">
        <AccountAddBar
          value={newRemark}
          onChange={setNewRemark}
          onSubmit={() => void handleAdd()}
          placeholder="输入新账号备注名（如：大号 / B服小号）..."
          buttonLabel="添加账号槽位"
        />

        <div className="flex flex-col gap-2">
          {!accState ? (
            <button
              type="button"
              onClick={() => void loadAccounts(game.iconName).catch(showError)}
              className="rounded-xl border border-dashed border-white/12 py-10 text-xs text-zinc-300 hover:bg-white/5"
            >
              尚未取得账号数据，点击重新加载
            </button>
          ) : accState.accounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/12 py-10 text-center text-xs text-zinc-400">
              暂无账号记录，请先在上方添加账号槽位，随后点击「记录当前登录」。
            </div>
          ) : (
            accState.accounts.map((acc) => {
              const badges: AccountSlotBadge[] = [];
              if (acc.isDefault) badges.push({ label: '默认', tone: 'accent' });
              badges.push({
                label: acc.hasSnapshot ? '已备份凭证' : '未记录凭证',
                tone: acc.hasSnapshot ? 'success' : 'neutral',
              });

              return (
                <AccountSlotRow
                  key={acc.id}
                  remark={acc.remark}
                  enabled={acc.isEnabled}
                  onToggleEnabled={(checked) =>
                    void rpc('accounts.setEnabled', {
                      iconName: game.iconName,
                      accountId: acc.id,
                      enabled: checked,
                    })
                      .then(() => loadAccounts(game.iconName))
                      .catch(showError)
                  }
                  badges={badges}
                  isDefault={acc.isDefault}
                  isEditing={editingId === acc.id}
                  editingText={editingText}
                  onEditingTextChange={setEditingText}
                  onStartEdit={() => {
                    setEditingId(acc.id);
                    setEditingText(acc.remark);
                  }}
                  onSubmitEdit={() => void handleRenameSubmit(acc.id).catch(showError)}
                  onCancelEdit={() => setEditingId(null)}
                  backupLabel="记录当前登录"
                  backupDisabled={busyId === acc.id}
                  onBackup={() => void handleBackup(acc.id, acc.remark)}
                  hasSnapshot={acc.hasSnapshot}
                  applyLabel="应用"
                  applyDisabled={busyId === acc.id || isSettingDefault}
                  onApply={() => void handleSetDefault(acc.id, acc.remark)}
                  defaultDisabled={isSettingDefault}
                  onSetDefault={() => void handleSetDefault(acc.id)}
                  isConfirmDelete={confirmDeleteId === acc.id}
                  onRequestDelete={() => setConfirmDeleteId(acc.id)}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                  onConfirmDelete={() => {
                    void rpc('accounts.delete', {
                      iconName: game.iconName,
                      accountId: acc.id,
                    })
                      .then(() => {
                        setConfirmDeleteId(null);
                        return loadAccounts(game.iconName);
                      })
                      .catch(showError);
                  }}
                />
              );
            })
          )}
        </div>
      </div>
    </ModalShell>
  );
}
