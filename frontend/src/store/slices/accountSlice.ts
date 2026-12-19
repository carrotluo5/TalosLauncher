import { rpc } from '../../bridge/client';
import type { AccountInfoDto, AccountStateDto } from '../../bridge/types';
import type { LauncherGet, LauncherRuntime, LauncherSet, LauncherState } from './types';

export function canLaunchWithAccount(account: AccountInfoDto): boolean {
  return account.isEnabled && account.hasSnapshot;
}

export function resolveEffectiveAccountId(
  accState: AccountStateDto | undefined,
  preferredId: string | undefined,
): string {
  if (!accState) return '';
  const launchAccounts = accState.accounts.filter(canLaunchWithAccount);
  if (preferredId && launchAccounts.some((a) => a.id === preferredId)) {
    return preferredId;
  }
  const defaultAccount = launchAccounts.find((a) => a.id === accState.defaultAccountId);
  return defaultAccount?.id ?? launchAccounts[0]?.id ?? '';
}

export type AccountSlice = Pick<
  LauncherState,
  'accounts' | 'selectedAccountIds' | 'loadAccounts' | 'setSelectedAccountId' | 'setDefaultAccount'
>;

export function createAccountSlice(
  set: LauncherSet,
  get: LauncherGet,
  rt: LauncherRuntime,
): AccountSlice {
  rt.saveAccountState = (iconName, accountState, useDefault = false) => {
    set((s) => {
      let selectedAccountIds = s.selectedAccountIds;
      const preferredId = selectedAccountIds[iconName];
      const keepPreference = !useDefault && accountState.accounts.some(
        (account) => account.id === preferredId && canLaunchWithAccount(account),
      );
      if (preferredId && !keepPreference) {
        selectedAccountIds = { ...selectedAccountIds };
        delete selectedAccountIds[iconName];
      }
      return { accounts: { ...s.accounts, [iconName]: accountState }, selectedAccountIds };
    });
  };

  return {
    accounts: {},
    selectedAccountIds: {},

    loadAccounts: (iconName) => {
      const request: Promise<void> = rpc<AccountStateDto>('accounts.getState', { iconName })
        .then(
          (accountState) => {
            const latest = rt.accountReads.get(iconName);
            if (latest !== request) return latest;
            rt.saveAccountState(iconName, accountState);
          },
          (error) => {
            const latest = rt.accountReads.get(iconName);
            if (latest !== request) return latest;
            // A launch with account switching must retry rather than use a stale snapshot.
            const accounts = { ...get().accounts };
            delete accounts[iconName];
            set({ accounts });
            throw error;
          },
        )
        .finally(() => {
          if (rt.accountReads.get(iconName) === request) rt.accountReads.delete(iconName);
        });
      rt.accountReads.set(iconName, request);
      return request;
    },

    setSelectedAccountId: (iconName, accountId) =>
      set((s) => ({
        selectedAccountIds: {
          ...s.selectedAccountIds,
          [iconName]: accountId,
        },
      })),

    setDefaultAccount: async (iconName, accountId, apply) => {
      const previous = rt.accountDefaultChanges.get(iconName);
      const request = (async () => {
        await previous?.catch(() => {});
        const method = apply ? 'accounts.switch' : 'accounts.setDefault';
        const accountState = await rpc<AccountStateDto>(method, { iconName, accountId });
        rt.accountReads.delete(iconName);
        rt.saveAccountState(iconName, accountState, true);
      })();
      rt.accountDefaultChanges.set(iconName, request);
      try {
        await request;
      } finally {
        if (rt.accountDefaultChanges.get(iconName) === request) rt.accountDefaultChanges.delete(iconName);
      }
    },
  };
}
