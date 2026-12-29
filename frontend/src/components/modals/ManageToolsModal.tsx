import { useEffect, useMemo } from 'react';
import {
  ManageToolsModalContent,
  type ManagedToolItem,
} from '@launcher-kit/ui';
import { isWebView2, rpc } from '../../bridge/client';
import { useLauncherStore } from '../../store/useLauncherStore';
import { ModalShell } from './ModalShell';

export function ManageToolsModal() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const toolStates = useLauncherStore((s) => s.toolStates);
  const loadToolState = useLauncherStore((s) => s.loadToolState);
  const probeToolWebsite = useLauncherStore((s) => s.probeToolWebsite);
  const importToolIcon = useLauncherStore((s) => s.importToolIcon);
  const addBuiltInTool = useLauncherStore((s) => s.addBuiltInTool);
  const addCustomTool = useLauncherStore((s) => s.addCustomTool);
  const removeTool = useLauncherStore((s) => s.removeTool);
  const reorderTools = useLauncherStore((s) => s.reorderTools);
  const refreshCustomToolIcon = useLauncherStore((s) => s.refreshCustomToolIcon);
  const resetTools = useLauncherStore((s) => s.resetTools);
  const pushToast = useLauncherStore((s) => s.pushToast);
  const closeModal = useLauncherStore((s) => s.closeModal);

  const activeGame = games.find((g) => g.iconName === selectedIconName);
  const state = toolStates[selectedIconName];

  useEffect(() => {
    if (selectedIconName) {
      void loadToolState(selectedIconName);
    }
  }, [selectedIconName, loadToolState]);

  const activeTools = useMemo<ManagedToolItem[]>(
    () =>
      (state?.activeTools ?? activeGame?.tools ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        url: t.url,
        iconUrl: t.iconUrl,
        builtIn: t.builtIn,
        isEnabled: t.isEnabled !== false,
      })),
    [state?.activeTools, activeGame?.tools],
  );

  const builtInTools = useMemo<ManagedToolItem[]>(
    () =>
      (state?.builtInTools ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        url: t.url,
        iconUrl: t.iconUrl,
        builtIn: true,
        isEnabled: t.isEnabled !== false,
      })),
    [state?.builtInTools],
  );

  const customTools = useMemo<ManagedToolItem[]>(
    () =>
      (state?.customTools ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        url: t.url,
        iconUrl: t.iconUrl,
        builtIn: false,
        isEnabled: t.isEnabled !== false,
      })),
    [state?.customTools],
  );

  return (
    <ModalShell
      title="管理与排序快捷工具"
      subtitle="左侧可拖拽排序或拖出移除，右侧可添加快捷网站"
      widthClass="w-[840px]"
      onClose={closeModal}
    >
      <ManageToolsModalContent
        nativeHost={isWebView2()}
        scopeLabel={activeGame ? `当前区服：${activeGame.displayName}` : undefined}
        urlPlaceholder="网址，如 https://penguin-stats.cn/"
        activeTools={activeTools}
        builtInTools={builtInTools}
        customTools={customTools}
        canReset={Boolean(selectedIconName)}
        onReset={() => {
          if (selectedIconName) return resetTools(selectedIconName);
        }}
        onAddBuiltIn={(toolId, insertIndex) => {
          if (selectedIconName) return addBuiltInTool(selectedIconName, toolId, insertIndex);
        }}
        onAddCustom={async (payload) => {
          if (!selectedIconName) return;
          await addCustomTool(selectedIconName, payload);
        }}
        onRemoveTool={(tool) => {
          if (selectedIconName) return removeTool(selectedIconName, tool.id);
        }}
        onReorderTools={(orderedIds) => {
          if (selectedIconName) return reorderTools(selectedIconName, orderedIds);
        }}
        onProbeWebsite={probeToolWebsite}
        onPickLocalIcon={async () => {
          const filePath = await rpc<string | null>('dialog.pickImageFile', {
            title: '选择自定义工具图标',
          });
          if (!filePath) return null;
          const imported = await importToolIcon(filePath);
          return { iconPath: filePath, iconUrl: imported.iconUrl };
        }}
        onRefreshCustomIcon={async (toolId) => {
          if (selectedIconName) await refreshCustomToolIcon(selectedIconName, toolId);
        }}
        onNotify={pushToast}
      />
    </ModalShell>
  );
}
