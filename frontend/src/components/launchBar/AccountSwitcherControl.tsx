import { FrostLayer } from '@launcher-kit/ui';
import { ChevronDown, Users } from 'lucide-react';
import type { AccountInfoDto } from '../../bridge/types';

interface AccountSwitcherControlProps {
  iconName: string;
  launchAccounts: AccountInfoDto[];
  resolvedAccountId: string;
  selectedAccount: AccountInfoDto | undefined;
  accountOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onOpenManager: () => void;
  onSelectAccount: (iconName: string, accountId: string) => void;
}

export function AccountSwitcherControl({
  iconName,
  launchAccounts,
  resolvedAccountId,
  selectedAccount,
  accountOpen,
  onToggleOpen,
  onClose,
  onOpenManager,
  onSelectAccount,
}: AccountSwitcherControlProps) {
  return (
    <div className="relative flex items-center gap-2">
      <button
        type="button"
        onClick={onOpenManager}
        title="管理账号快照"
        className="hg-glass-btn flex h-11 w-11 items-center justify-center rounded-full text-zinc-100 shadow-lg"
      >
        <Users className="h-4.5 w-4.5" />
      </button>

      <div className="relative">
        <button
          type="button"
          data-testid="account-switcher-btn"
          data-selected-account-id={resolvedAccountId}
          onClick={onToggleOpen}
          className="hg-glass-btn flex h-11 min-w-[126px] max-w-[172px] items-center justify-between gap-2 rounded-full px-4 text-xs text-white shadow-lg"
        >
          <span className="truncate">
            {selectedAccount?.remark || '暂无可切换账号'}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
        </button>

        {accountOpen && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={onClose}
            />
            <div className="absolute bottom-full left-0 z-40 mb-2 w-56 rounded-[14px] hg-popover p-1.5">
              <FrostLayer />
              {launchAccounts.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenManager();
                  }}
                  className="w-full rounded-lg px-3 py-2 text-left text-xs text-zinc-300 hover:bg-white/10"
                >
                  暂无可切换账号，点击管理
                </button>
              ) : (
                launchAccounts.map((acc) => {
                  const active = acc.id === selectedAccount?.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      data-testid={`account-option-${acc.id}`}
                      onClick={() => {
                        onSelectAccount(iconName, acc.id);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                        active
                          ? 'bg-white/12 font-semibold text-white'
                          : 'text-zinc-300 hover:bg-white/8'
                      }`}
                    >
                      <span className="truncate">{acc.remark}</span>
                      {acc.isDefault && (
                        <span
                          className="ml-2 shrink-0 text-[10px]"
                          style={{ color: 'var(--accent)' }}
                        >
                          默认
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
