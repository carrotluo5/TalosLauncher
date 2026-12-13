import { useState } from 'react';
import {
  Check,
  Edit3,
  Plus,
  Save,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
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

  const showError = (error: unknown) => pushToast('error', error instanceof Error ? error.message : String(error));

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
      widthClass="w-[760px]"
      onClose={closeModal}
    >
      <div className="flex flex-col gap-4">
        {/* Add account bar */}
        <div className="flex items-center gap-2.5">
          <input
            type="text"
            value={newRemark}
            onChange={(e) => setNewRemark(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAdd();
            }}
            placeholder="输入新账号备注名（如：大号 / B服小号）..."
            className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-white/40"
          />
          <button
            type="button"
            onClick={() => void handleAdd()}
            className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition hover:brightness-110"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
          >
            <Plus className="h-4 w-4" />
            <span>添加账号槽位</span>
          </button>
        </div>

        {/* Account rows */}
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
              const isEditing = editingId === acc.id;
              const isConfirmDel = confirmDeleteId === acc.id;

              return (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <input
                      type="checkbox"
                      checked={acc.isEnabled}
                      onChange={(e) =>
                        void rpc('accounts.setEnabled', {
                          iconName: game.iconName,
                          accountId: acc.id,
                          enabled: e.target.checked,
                        }).then(() => loadAccounts(game.iconName)).catch(showError)
                      }
                      title="启用/禁用该账号在下拉框中显示"
                      className="h-4 w-4 accent-[var(--accent)]"
                    />

                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void handleRenameSubmit(acc.id).catch(showError);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              setEditingId(null);
                            }
                          }}
                          autoFocus
                          className="rounded border border-white/25 bg-black/50 px-2.5 py-1 text-sm text-white outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameSubmit(acc.id).catch(showError)}
                          className="rounded bg-emerald-500/20 p-1.5 text-emerald-300 hover:bg-emerald-500/30"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-white">
                            {acc.remark}
                          </span>
                          {acc.isDefault && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--accent)',
                                color: 'var(--accent-fg)',
                              }}
                            >
                              默认
                            </span>
                          )}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              acc.hasSnapshot
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-zinc-700/50 text-zinc-400'
                            }`}
                          >
                            {acc.hasSnapshot ? '已备份凭证' : '未记录凭证'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === acc.id}
                      onClick={() => void handleBackup(acc.id, acc.remark)}
                      className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/12"
                      title="把当前游戏客户端登录状态保存到此槽位"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>记录当前登录</span>
                    </button>

                    {acc.hasSnapshot && (
                      <button
                        type="button"
                        disabled={busyId === acc.id || isSettingDefault}
                        onClick={() => void handleSetDefault(acc.id, acc.remark)}
                        className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/12"
                        title="立即写入此账号缓存"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>应用</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isSettingDefault}
                      onClick={() => void handleSetDefault(acc.id)}
                      className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/12 hover:text-amber-300"
                      title="设为默认"
                    >
                      <Star className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(acc.id);
                        setEditingText(acc.remark);
                      }}
                      className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/12 hover:text-white"
                      title="重命名"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isConfirmDel) {
                          setConfirmDeleteId(acc.id);
                          return;
                        }
                        void rpc('accounts.delete', {
                          iconName: game.iconName,
                          accountId: acc.id,
                        }).then(() => {
                          setConfirmDeleteId(null);
                          return loadAccounts(game.iconName);
                        }).catch(showError);
                      }}
                      className={`rounded-lg border px-2 py-1.5 text-xs transition ${
                        isConfirmDel
                          ? 'border-red-500/60 bg-red-500/25 text-red-200'
                          : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-red-500/15 hover:text-red-300'
                      }`}
                      title="删除"
                    >
                      {isConfirmDel ? '确认删除' : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </ModalShell>
  );
}
