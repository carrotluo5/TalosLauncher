# DESIGN.md — TalosLauncher 设计覆盖规范

> 本文件是 `TalosLauncher` 的产品层设计覆写规范，**基础几何、WebView2 护栏、排版阶梯、共享组件与动效时序以 [`LauncherKit` 底座 `DESIGN.md`](E:/Agent项目/LauncherKit/DESIGN.md)（同步后见 `shared/launcher-kit/DESIGN.md`）为唯一权威来源**。

---

## 0. WebView2 硬护栏速查（最高优先级）

- **视口锁定**：WebView2 画布 `1280×740`（`MainWindow` `1304×764`），双岛裁剪 `Rect(12, 12, 94, 716)` + `Rect(116, 12, 1152, 716)`；禁用移动端响应式改造。
- **零 `backdrop-filter` / `backdrop-blur`**：`frontend/src` 严禁实时背景模糊；局部磨砂一律走 `StageFrost` + `<FrostLayer />` 或实色/半透底。
- **模态同步**：单一 `ModalHost`（`z-50`）内 `ModalBackdrop`（45% 黑，200ms cubic-out）与 `ModalShell` 同级渲染，同步 WPF `OuterGlassDimmer`；模糊仅施加于 `inert` 主界面岛内。
- **拖拽与 Portal**：排序仅在二级弹窗（`AddGameModal`、`ManageToolsModal`）内用 Pointer Events 完成，右键菜单与拖拽幽灵必须 `createPortal` 到 `document.body` 并钳制在主舞台岛内。
- **底座只读**：严禁直接编辑 `shared/launcher-kit`；修改共享样式需先经审核在 `E:\Agent项目\LauncherKit` 执行。

---

## 1. 产品主题色板（覆盖底座变量）

来源：[`frontend/src/index.css`](frontend/src/index.css) 与 [`frontend/src/theme/gameThemes.ts`](frontend/src/theme/gameThemes.ts)。

### 1.1 表面覆写

```css
--surface-glass: rgba(24, 23, 26, 0.58);
--surface-glass-hover: rgba(58, 56, 64, 0.78);
```

### 1.2 游戏家族强调色预设

| 预设 | `--accent` | `--accent-hover` | `--accent-pressed` | `--accent-fg` | `--accent-glow` | `badgeText` |
| --- | --- | --- | --- | --- | --- | --- |
| **Endfield（默认）** | `#FDFC00` | `#FEFD4D` | `#E4E300` | `#000000` | `rgba(253, 252, 0, 0.34)` | `#FDFC00` |
| **Arknights** | `#22BBFF` | `#38C2FF` | `#1FA8E5` | `#04131D` | `rgba(34, 187, 255, 0.34)` | `#6BD4FF` |

> 两套主题均为高明度强调色，按钮与徽标文字统一使用深色 `--accent-fg`，严禁改成纯白字。

### 1.3 产品专属布局微调

- `.dashboard-metrics > :last-child:nth-child(odd)`：奇数个指标卡片时，末项自动跨两列转为横向摘要行（避免网格空洞）。

---

## 2. 主舞台与模块清单

| 区域 | 组件 / 文件 | 职责与视觉要点 |
| --- | --- | --- |
| 左岛 | `GameSidebar` | 渠道图标列表（右键菜单 Portal 到主舞台岛内，不直接拖拽）+ 底部 `SidebarBottomButton` |
| 顶部左 | `GameInfoHud` | 渠道徽标、游戏名、版本/状态紧凑胶囊（`h-9`） |
| 顶部右 | `TitleBar` + `GameDataPanel` | 按需显示「导入 Xel 数据」/「下载切服资源」/ `UpdateAvailablePill`、游玩时长胶囊、下载中心、切服资源、设置、最小化、关闭（统一 `h-9`） |
| 右侧栏 | `QuickToolRail` | 顶部森空岛 / SKPORT 每日签到入口（带凭据绿点指示）、自定义快捷工具、管理入口、分割线、打开目录、完整性校验与修复 |
| 底部左 | `NoticePanel` | 官方公告轮播与列表，复用 `@launcher-kit/ui` `NoticePanel` + `FrostLayer` |
| 底部右 | `LaunchCommandBar` | 含 `AccountSwitcherControl`、`DownloadTelemetryCard`、`LaunchActionMenu` 与主动作大胶囊（启动 / 更新 / 预载 / 暂停 / 停止） |
| 弹层 | `ModalHost` | 懒加载业务弹窗 + 启动引导弹窗 |

### 弹窗清单

- **全局设置（`GlobalSettingsModal`，6 标签）**：常规设置（`GeneralTab`）、切服资源 `load/`（`PayloadsTab`）、Xel 数据迁移（`MigrationTab`）、视觉与外观（`AppearanceTab`）、运行日志（`LogsTab`）、关于项目（`AboutTab`）
- **核心业务弹窗**：`AccountManagerModal`、`DownloadsModal`、`SignHubModal`（`SignCredentialsPanel` / `SignLoginPanel`）、`AddGameModal`、`GameSettingsModal`、`ManageToolsModal`、`PlaytimeModal`
- **启动引导弹窗**：`MigrationBannerModal`、`MissingPayloadModal`、`PayloadOnboardingModal`

---

## 3. 预览与验收流程

1. **浏览器快速截图（搭配 `oil-ui`）**：
   ```powershell
   # 在 frontend/ 启动预览
   npm.cmd run dev
   # 浏览器预览视口 1304x764（含外圈 12px 代理框，内部双岛精确对应原生 WebView2 1280x740）
   node "C:\Users\carro\.gemini\config\skills\oil-ui\scripts\shoot.mjs" http://127.0.0.1:5173 --size 1304x764 --out <tempDir>
   ```
2. **完整本地构建、护栏校验与单元测试**：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\build-deploy.ps1
   ```
   - 输出至仓库内 gitignored 目录 `TalosLauncher\TalosLauncher.exe`；勿杀死用户正在运行的进程，勿保留 `src\TalosLauncher.Host\bin\`。
   - 涉及 UI 视觉变更时，最终需启动真机窗口确认透明外框、`OuterGlassDimmer` 200ms 过渡与双岛裁剪边缘无黑边或瓦片接缝。
