# TalosLauncher development guide

This guide is for maintainers and coding agents. Player-facing installation and usage are in the [project README](../README.md). The desktop app requires Windows 10 22H2 or later and Microsoft Edge WebView2 Runtime.

TalosLauncher is a clean-architecture desktop launcher built on **.NET 10 (`x64`) + WPF + `WebView2CompositionControl` + React 19 / TypeScript / Tailwind CSS v4 / Zustand / Framer Motion**, reusing multi-server switching, Hypergryph updates, Skland/SKPORT sign-in, and game data logic adapted from [Xel-Launcher](https://github.com/lTinchl/Xel-Launcher) (Apache-2.0) and [Hi3Helper.Plugin.Hypergryph](https://github.com/misaka10843/Hi3Helper.Plugin.Hypergryph) (MIT).

---

## 1. Critical Invariants & Pitfalls (Read Before Editing)

### 1.1 Window Geometry & WPF Clip Coupling (`MainWindow` <-> React)
Do **not** change window dimensions, sidebar width, shell padding, or gap in React without updating `MainWindow.xaml.cs` in lockstep:

| Layer | File | Exact Geometry |
| --- | --- | --- |
| WPF `Window` | `src/TalosLauncher.Host/MainWindow.xaml` | `Width="1304"`, `Height="764"`, `AllowsTransparency="True"`, `WindowStyle="None"`, `ResizeMode="CanMinimize"`, `Background="Transparent"` |
| Outer Drop Shadow Border | `src/TalosLauncher.Host/MainWindow.xaml` | `Margin="12"`, `CornerRadius="28"`, `BorderBrush="#66FFFFFF"`, `DropShadowEffect(BlurRadius=18, ShadowDepth=4, Opacity=0.24)` |
| Frosted Gray Glass Bezel (`OuterGlassShell`) | `src/TalosLauncher.Host/MainWindow.xaml` | `Margin="12"`, `CornerRadius="28"`, `Background="#5CD2D6DC"`, `BorderBrush="#88E6EAF0"`, `MouseLeftButtonDown="OuterGlassShell_MouseLeftButtonDown"` (`DragMove()`) |
| Native Modal Dimmer (`OuterGlassDimmer`) | `src/TalosLauncher.Host/MainWindow.xaml` | `Margin="12"`, `CornerRadius="28"`, `Background="#73000000"`, `Opacity="0"`, `IsHitTestVisible="False"` (animated via `SetOverlayMode`) |
| `WebView2CompositionControl` | `src/TalosLauncher.Host/MainWindow.xaml` | `Margin="12"`, `Width="1280"`, `Height="740"`, `DefaultBackgroundColor="#00000000"` |
| Permanent Island Clip (`ApplyIslandClip()`) | `src/TalosLauncher.Host/MainWindow.xaml.cs` | Left Island `Rect(12, 12, 94, 716, r=16)` + Stage Island `Rect(116, 12, 1152, 716, r=16)` |
| React Root (`nativeHost`) | `frontend/src/App.tsx` | `h-screen w-screen gap-[10px] p-[12px]` (no `p-3` shadow margin when hosted inside WPF) |
| Left Island (`<aside>`) | `frontend/src/components/GameSidebar.tsx` | `w-[94px] rounded-[16px]`; inner gap `10px` -> Stage `<main>` starts at `x=116`, width `1152px` (`12 + 94 + 10 + 1152 + 12 = 1280`) |

**Concentric radius rule**: `R_outer (28px) - padding (12px) = R_inner (16px)`. If you change `w-[94px]`, `p-[12px]`, or `gap-[10px]`, you **must** update the `Media.RectangleGeometry` rects in `MainWindow.xaml.cs` `ApplyIslandClip()`.

The WPF measurements are device-independent pixels. The application manifest declares `PerMonitorV2` DPI awareness. Verify host rendering at 100%, 125%, and 150% display scaling, including the rounded boundaries, native dimmer, and pointer alignment. The browser preview can verify the React layout and handlers. The outer bezel and clipping also need a desktop check in WebView2.

### 1.2 Eliminating the WebView2 Black Outer Frame
WebView2 Runtime `158.x` `WebView2CompositionControl` falls back to opaque/black backing pixels in empty DOM transparent padding areas. Both protections must stay intact:
1. `MainWindow.xaml.cs` sets `Environment.SetEnvironmentVariable("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "00FFFFFF")` **before** `CoreWebView2Environment.CreateAsync`, and sets `WebView.DefaultBackgroundColor = Color.Transparent` both in the constructor and after `EnsureCoreWebView2Async`.
2. `ApplyIslandClip()` **permanently** clips WebView2 to the two `16px` rounded islands (`Rect(12, 12, 94, 716)` and `Rect(116, 12, 1152, 716)`). **Never** expand `WebView.Clip` over the `12px` glass bezel or `10px` divider — doing so causes Runtime 158 to render the bezel black during modal fade transitions. Because `WebView.Clip` never changes, all `ModalShell` dialogs (`widthClass <= 860px`) and right-click context menus (`left: 122px` in host) must fit cleanly inside the clipped islands.
3. **Ghost `Chrome_WidgetWin_1` click-through guard**. WebView2 Runtime `158.x` composition mode creates an `alpha=0` layered helper window (`Chrome_WidgetWin_1`, `0x08280080`) without `WS_EX_TRANSPARENT` that would otherwise intercept desktop/widget mouse clicks beneath the launcher (upstream WebView2 issue `#5668`). `WebViewGhostWindowGuard` hooks `core.BrowserProcessId` via WinEvent and adds `WS_EX_TRANSPARENT` whenever `WebViewGhostWindowPolicy` matches that transparent ghost signature (and restores it if `bAlpha > 0`), while `MainWindow` collapses `WebView.Visibility` during tray-hide and minimize and disposes `WebView` on exit.

### 1.3 Smooth Modal Close Transition (`ModalShell` + Native `OuterGlassDimmer`)
To prevent a two-stage close flash between the outer glass bezel and inner islands:
- `ModalShell.tsx` wraps `<motion.div data-testid="modal-backdrop">` (`bg-black/45`, `opacity: 0 <-> 1`, `0.2s` `cubic-bezier(0.22, 1, 0.36, 1)`) around the modal card.
- `App.tsx` triggers `rpc('window.setOverlayMode', { active: Boolean(modal) })` immediately inside `useLayoutEffect([modal])`.
- `MainWindow.xaml.cs` `SetOverlayMode(bool active)` runs a `200ms` `CubicEase` (`EaseOut`) `DoubleAnimation` (`HandoffBehavior.SnapshotAndReplace`) on `OuterGlassDimmer.Opacity` (`#73000000`, matching `bg-black/45`). The native bezel and gap fade over the same duration as `ModalShell` while the WebView clip remains fixed.

### 1.4 Chromium `256px` GPU Tile `backdrop-filter` Seam Pitfall
Do **not** apply CSS `backdrop-filter: blur(...)` to `.hg-glass` or `.hg-glass-btn` in `frontend/src/index.css`. In Chromium/WebView2 Runtime 158, hardware Skia splits `backdrop-filter` sampling across `256px` GPU tile boundaries (notably at `x=768px` under the top-right playtime pill), producing a visible vertical brightness seam on the left edge of the pill. `.hg-glass` and `.hg-glass-btn` must use uniform translucent charcoal fills (`rgba(24, 24, 28, 0.76/0.78)`) with `overflow: hidden; isolation: isolate; transform: translateZ(0);`. (`QuickToolRail` uses `[data-testid="quick-tool-rail"]` standalone `backdrop-blur` with `rgba(68, 70, 76, 0.22)` and `grayscale(52%)`.)

### 1.5 Drag-and-Drop, Clamping & `createPortal` Containment Rules
- **Never use HTML5 `draggable` / `onDragStart` / `onDrop`** for launcher reordering or channel management. `WebView2CompositionControl` OS graphics capture routes synthetic pointer events where HTML5 `drop` fails reliably.
- Use **Pointer Events** (`onPointerDown` + `window` `pointermove` / `pointerup` / `pointercancel`, `5px` activation threshold, `draggable={false}`, `select-none touch-none`) as implemented in `AddGameModal.tsx` and `ManageToolsModal.tsx`.
- **Every `position: fixed` drag ghost or context menu inside a modal or blurred/transformed ancestor MUST use `createPortal(..., document.body)`** (`react-dom`). CSS `transform` or `backdrop-filter` creates a new containing block that shifts non-portaled `fixed` children down-right by the ancestor's viewport offset.
- **Drag preview and drop coordinates**. Channel and quick-tool drag-and-drop sorting live exclusively inside their secondary modals (`AddGameModal` and `ManageToolsModal`) rather than on the main screen (`GameSidebar` and `QuickToolRail`). Both modals clamp the drag preview inside the Main Stage Island and use the raw pointer position for drop decisions, tracking the active pointer and canceling on window blur, pointer cancellation, or lost pointer capture.

### 1.6 Data Isolation, Reproducible Third-Party Patching & Lifecycle Guards
- **Config isolation**: `src/TalosLauncher.Core/Services/LauncherPaths.cs` uses `[ModuleInitializer]` (`EnsureIsolatedConfigDir`) and `Program.Main` explicitly sets `XELLAUNCHER_CONFIG_DIR` to `%LocalAppData%\TalosLauncher` before calling any upstream helper. **Never** write to or mutate `%LocalAppData%\XelLauncher`.
- **Pinned third-party dependency & tracked CoreCLR GC patch**. `third_party/` is gitignored. The bootstrap script prepares `Hi3Helper.Plugin.Hypergryph` at `7ac7fdb52218a748628c17d986942f0ad09e57c1` with `Hi3Helper.Plugin.Core` at `46ce6102d4bae1daab56748ddb8d1b210e18a970` and `SevenZipExtractor` at `6ab4ad60b069a29c1fe0556ba6c81b983034363b`. It applies the [GC delegate-rooting patch](../patches/Hi3Helper.Plugin.Core-root-export-delegates.patch) to `SharedStatic.cs` so delegates registered by `TryRegisterApiExport<T>` remain alive while their unmanaged function pointers are registered. The build script checks those revisions and the full patch before proceeding. `CoreBootstrap.Initialize()` also calls `PluginDiagnostics.Initialize()` at startup.
- **Cache clearing and download pause**. Cache clearing acquires the same installation lease as maintenance, validates the paths, and clears the saved preload completion state of channels sharing that installation. Channels sharing a directory receive the same pause state and can resume once cancellation finishes.
- **Server payload onboarding and missing-payload switch guard**. Installers ship without `load/`. On clean installs (after Xel migration check) when `PayloadOnboardingDismissed` is `false` and `load/` has no online payloads, `PayloadOnboardingModal` offers selective channel downloads or local import. While shared-root channels lack `load/` assets, `TitleBar` promotes a `下载切服资源` pill (without `backdrop-filter`). Before switching servers or applying shared-root payloads, `GameLifecycleService.EnsurePayloadReadyForSwitch` throws `MissingServerPayloadException` (`ErrorCode = "MISSING_SERVER_PAYLOAD"`) instead of silently launching the wrong base client, opening `MissingPayloadModal` for one-click download/import and retry.
- **Per-channel account selection**. The store records explicit account choices by channel. The launch button and request resolve the same enabled account with a backup. Applying an account or setting a new default clears the previous choice for that channel. With no eligible backup, the game starts using its current session.
- **Stop-game targeting & keep-open launch**. `AppConfig.CloseAfterLaunch` defaults to `false` so the launcher remains open after starting the game and can invoke `GameLifecycleService.StopAsync`. `GameStatusService.GetCachedStatus` / `RefreshStatusAsync` computes `canStop` via `GameStatusService.IsStopTarget` so only the channel owning the running game process offers Stop, while shared-root peers stay visible as running with stop disabled.
- **Crash-safe playtime persistence (`GamePlaytime.cs`)**. Tracking writes UTF-8 (no BOM) temp files with `FileOptions.WriteThrough` and `Flush(flushToDisk: true)` before atomic `File.Replace` rotation into `playtime.json.bak` (rotating only when the outgoing primary parses cleanly). Corrupt primaries are quarantined as `playtime.json.corrupt-*` and recovered automatically from `.bak`. Saves are throttled to `30` seconds during active play, with immediate flush on game exit, midnight crossing, `MainWindow.OnWindowClosing` (`GamePlaytime.Flush(stopTracking: true)`), and `AppDomain.CurrentDomain.ProcessExit`; Xel migration calls `GamePlaytime.Reload()` after copying `playtime.json`. `App.Game.Dashboard.TotalPlaytime` renders as `总时长：{0:0.0} 小时` (`Total: {0:0.0} h` in English).
- **Build output & process safety**. The normal host build writes to `D:\Talos\` as `TalosLauncher.exe`. Keep `src\TalosLauncher.Host\bin\` out of the workspace, keep unit tests isolated to temp directories (never mutating live `%LocalAppData%\TalosLauncher` files or formal user install directories), and never terminate user-owned `TalosLauncher`, `XelLauncher`, or `Hypergryph Launcher` processes (pass `-p:TalosPackagingOutputPath=<tempDir>` to verify builds cleanly if `D:\Talos\TalosLauncher.exe` is currently running).

---

## 2. Repository & Architecture Map

```text
TalosLauncher.sln                      # .NET 10 x64 solution
Directory.Build.props                  # Product version and GitHub repository metadata
AGENTS.md                              # Concise agent guardrails & quick commands
README.md                              # Player-facing download, features and usage
docs/
  DEVELOPMENT.md                       # Maintainer and agent reference (this file)
  images/                              # Compressed WebP showcase screenshots referenced by README
.github/workflows/windows-release.yml # Windows build, tests and tagged releases
installer/
  TalosLauncher.iss                    # Per-user Windows installer
  Languages/                           # ChineseSimplified.isl + Inno-Setup-LICENSE.txt
scripts/
  bootstrap-third-party.ps1            # Clones pinned Hi3Helper.Plugin.Hypergryph + applies/verifies patch
  build-deploy.ps1                     # Verifies patch -> builds UI -> D:\Talos\TalosLauncher.exe -> xUnit
  package-release.ps1                  # Creates the Inno installer, update ZIP and SHA-256 sidecar
patches/
  Hi3Helper.Plugin.Core-root-export-delegates.patch  # Tracked SharedStatic.cs GC-rooting patch
frontend/                              # React 19 + TypeScript 5.7 + Tailwind v4 + Vite 6
  vite.config.ts                       # Outputs production bundle to ../src/TalosLauncher.Host/wwwroot
  src/
    App.tsx                            # Dual-island layout & immediate setOverlayMode dimmer sync
    bridge/client.ts & types.ts        # WebView2 RPC client + standalone browser preview fallback
    store/useLauncherStore.ts          # Zustand state & bridge event wiring
    theme/gameThemes.ts                # Per-game CSS variable tokens
    utils/format.ts                    # Size, speed & percentage formatting helpers
    components/
      GameSidebar.tsx                  # Left 94px Island, 60px icon tiles & Main-Stage context menu (no main-screen drag)
      TitleBar.tsx                     # 36px top bar pills/buttons (channel, account/data, payloads, settings, min, close)
      QuickToolRail.tsx                # Translucent blurred right-side quick action island (+ ManageToolsModal trigger above divider)
      NoticePanel.tsx                  # Split notice carousel (sliding animation) + tab panel (no scrollbar)
      GameInfoHud.tsx                  # Bottom-left channel badge & title overlay
      LaunchCommandBar.tsx             # Unified 2-in-1 Launch / Update / Repair / Stop pill, speed badge & account switcher
      GameDataPanel.tsx                # Compact 36px weekly/total playtime pill and Skland role metrics
      AppUpdatePanel.tsx               # Stable release check and app update controls
      ToastStack.tsx                   # Stacked bottom notification toasts
      HeroBackdrop.tsx                 # Official key art / custom video stage background
      TalosPlanetIcon.tsx              # Vector Talos-II emblem
      modals/
        ModalShell.tsx                 # Synchronized framer-motion backdrop + card shell
        AddGameModal.tsx               # Compact 92px icon-only left dock + pointer DnD (add/reorder/remove)
        ManageToolsModal.tsx           # Per-channel right-rail tool dock + custom site/icon probe + pointer DnD
        GameSettingsModal.tsx          # Per-channel root path, account switch, custom args, video bg
        GlobalSettingsModal.tsx        # General, server payloads (load/), Xel migration, theme, logs, about
        AccountManagerModal.tsx        # Saved multi-account switching per channel
        SignHubModal.tsx               # Skland (QR/SMS/Password/Token) & SKPORT sign-in + logs
        MigrationBannerModal.tsx       # One-time non-destructive import from XelLauncher
        PayloadOnboardingModal.tsx     # First-run selective server payload onboarding
        MissingPayloadModal.tsx        # Shared-root missing payload interception & retry
src/
  TalosLauncher.Host/                  # WPF .NET 10 host (Target: net10.0-windows10.0.17763.0, x64)
    app.manifest                       # PerMonitorV2 DPI awareness & Windows 10 compatibility
    Program.cs                         # Entry point, config dir isolation, CLI auto-sign & elevation flags
    MainWindow.xaml(.cs)               # Transparent WPF glass shell + OuterGlassDimmer + ApplyIslandClip + SetOverlayMode
    WebViewGhostWindowGuard.cs         # WinEvent hook making WebView2 158 alpha=0 Chrome_WidgetWin_1 click-through
    TrayMenuWindow.xaml(.cs)           # Native dark WPF tray context flyout (DPI-aware & Alt-Tab hidden)
    AutoSignRunner.cs                  # Headless CLI sign runner
    Assets/talos.ico                   # App & tray icon
    Bridge/BridgeDispatcher.cs         # JSON-RPC request router & push event dispatcher (+ RpcMessage.cs)
  TalosLauncher.Core/                  # C# business facade & upstream adapter layer
    Services/                          # AccountService, CoreBootstrap, DashboardService, GameCatalogService,
                                       # GameLifecycleService, GameMediaService, GameStatusService,
                                       # LauncherPaths, ServerPayloadService, SettingsService, SignService,
                                       # TalosUiPreferences, ToolCatalogService, WebsiteIconService,
                                       # WebViewGhostWindowPolicy, XelMigrationService,
                                       # AppUpdateMaintenance, AppUpdateManifest, AppUpdatePackage,
                                       # AppUpdateService, AppUpdateWorker
    Models/CoreDtos.cs                 # Serialized DTO contracts shared over RPC
    Shims/                             # AntdUiLocalizationShim, HypergryphPluginCompatShim, ImageSharpCompatShim (MIT SkiaSharp)
    Upstream/                          # Synced Xel-Launcher Helpers, Models, Resources
  TalosLauncher.Core.Tests/            # CoreTests.cs & AppUpdateTests.cs (47 xUnit tests: isolation, localization,
                                       # playtime persistence/recovery, ghost-window policy, website icon probing,
                                       # tools, stop targeting, payload guards, cache clearing, shims, GC, updates)
third_party/
  Hi3Helper.Plugin.Hypergryph/         # Arknights/Endfield game management plugins + 7z.dll (cloned by bootstrap script)
  Xel-Launcher-ref/                    # Optional read-only upstream source reference (gitignored, not required to build)
```

---

## 3. IPC / JSON-RPC Bridge Surface (`BridgeDispatcher.cs`)

### Virtual Hosts Mapped by `MainWindow.xaml.cs`
- `https://app.talos.local` -> `<AppBaseDir>/wwwroot`
- `https://covers.talos.local` -> `%LocalAppData%\TalosLauncher\GameCovers`
- `https://icons.talos.local` -> `<AppBaseDir>/Resources/Icon`
- `https://media.talos.local` -> `%LocalAppData%\TalosLauncher\CustomMedia`
- `https://toolicons.talos.local` -> `%LocalAppData%\TalosLauncher\CustomToolIcons`
- Dev override: `TALOS_DEV_URL` (e.g. `http://127.0.0.1:5173`)

### Verified RPC Methods (`frontend -> host`)
- **App / Window / Dialog**: `app.getBootState`, `app.openExternal`, `window.startDrag`, `window.minimize`, `window.toggleMaximize`, `window.close`, `window.getState`, `window.setOverlayMode`, `window.relaunchAsAdmin`, `dialog.pickFolder`, `dialog.pickVideoFile`, `dialog.pickImageFile`
- **App updates**. `app.checkUpdate` checks GitHub Releases, `app.prepareUpdate` downloads and checks the package, and `app.installUpdate` starts installation of the prepared package.
- **Games, Tools & Media**: `games.list`, `games.listChannels`, `games.select`, `games.add`, `games.remove`, `games.reorder`, `games.getStatus`, `games.refreshStatus`, `games.updateSettings`, `games.launch`, `games.stop`, `games.startUpdate`, `games.pauseUpdate`, `games.startPreload`, `games.startRepair`, `games.clearCache`, `tools.getState`, `tools.probeWebsite`, `tools.importIcon`, `tools.addBuiltIn`, `tools.addCustom`, `tools.remove`, `tools.reorder`, `tools.refreshCustomIcon`, `tools.reset`, `media.getCached`, `media.refresh`, `media.setCustomVideo`
- **Accounts**: `accounts.getState`, `accounts.add`, `accounts.backup`, `accounts.switch`, `accounts.setDefault`, `accounts.setEnabled`, `accounts.rename`, `accounts.delete`, `accounts.reorder`
- **Payloads / Migration / Settings / Logs**: `payloads.list`, `payloads.setAutoUpdate`, `payloads.update`, `payloads.cancel`, `payloads.importFromDir`, `migration.detect`, `migration.dismiss`, `migration.import`, `settings.get`, `settings.update`, `settings.openDir`, `logs.get`
- **Skland / SKPORT Sign & Dashboard**: `sign.getSkyland`, `sign.skylandCreateQr`, `sign.skylandPollQr`, `sign.skylandSendCode`, `sign.skylandLoginCode`, `sign.skylandLoginPassword`, `sign.skylandAddTokens`, `sign.skylandRemoveToken`, `sign.skylandClearTokens`, `sign.skylandSignNow`, `sign.skylandUpdateSettings`, `sign.skylandClearLogs`, `sign.getSkport`, `sign.skportLoginPassword`, `sign.skportAddTokens`, `sign.skportRemoveToken`, `sign.skportClearTokens`, `sign.skportSignNow`, `sign.skportUpdateSettings`, `sign.skportClearLogs`, `dashboard.get`, `dashboard.refresh`, `dashboard.switchRole`, `dashboard.setExpanded`, `dashboard.setVisible`

`games.stop` takes a channel `iconName` and waits for the matched game process to exit. `games.getStatus` returns `canStop` for the channel that owns the running game. Shared-directory peers can remain visible as running while their stop action is disabled.

### Host Push Events (`host -> frontend`)
`game:statusChanged`, `game:mediaUpdated`, `game:operationProgress`, `payload:progress`, `sign:progress`, `dashboard:updated`, `window:stateChanged`, `app:toast`, `app:openModal`.

---

## 4. Runtime Paths, CLI Flags & Environment Variables

| Identifier | Kind | Behavior |
| --- | --- | --- |
| `--skyland-auto-sign` | CLI arg | Runs `AutoSignRunner.RunSkyland()` headless and exits |
| `--skport-auto-sign` | CLI arg | Runs `AutoSignRunner.RunSkport()` headless and exits |
| `--elevate` | CLI arg | Prompts UAC elevation on startup |
| `--tray`, `t` | CLI args | Starts the desktop launcher hidden in the tray |
| `--talos-apply-update` | Internal CLI arg | Runs the staged app update worker |
| `--endfield-launch-worker` | Internal CLI arg | Fast decoy-parent launch worker before WPF/WebView2 initialization |
| `TALOS_NO_ELEVATE=1` | Env var | Skips automatic UAC elevation check (required for automated smoke tests) |
| `TALOS_DEV_URL` | Env var | Loads Vite dev server instead of `https://app.talos.local/index.html` |
| `TALOS_UPDATE_PACKAGE_TEST_PATH` | Env var | Path to a built update ZIP verified by `AppUpdateTests.ValidatesBuiltReleaseArchive` |
| `XELLAUNCHER_CONFIG_DIR` | Env var | Locked to `%LocalAppData%\TalosLauncher` by `LauncherPaths` & `Program.Main` |
| App configuration | Path | `%LocalAppData%\TalosLauncher\config.json` (plus `.bak` backup) |
| Playtime statistics | Path | `%LocalAppData%\TalosLauncher\playtime.json` (plus `.bak` backup and `.corrupt-*` quarantine) |
| Cached assets & WebView2 | Paths | `%LocalAppData%\TalosLauncher\{GameCovers,CustomMedia,CustomToolIcons,WebView2}` |
| Runtime logs | Paths | `<ExeDir>\logs\app.log` and `<ExeDir>\logs\update.log` (`D:\Talos\logs\` when test-deployed) |
| UI preferences | Path | `%LocalAppData%\TalosLauncher\talos-ui.json` |
| Channel payloads | Path | `<ExeDir>\load\`, including local Steam payloads in `load\EndSteam` |
| Application update stage | Path | `<ExeDir>\.talos-update-<id>\`, which contains the verified package, worker and rollback files |

---

## 5. Standard Build, Test & Verification Workflow (PowerShell)

> Use `npm.cmd` and `npx.cmd` in Windows PowerShell to avoid execution policy blocks on `.ps1` shims.

### Clean-Clone Bootstrap & Full Build / Test (`D:\Talos\TalosLauncher.exe`)
Install Git, the .NET 10 SDK and Node.js 22 with npm. On a fresh checkout, prepare the pinned plugin and install frontend dependencies from the npm lockfile.

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\bootstrap-third-party.ps1
Push-Location frontend
npm.cmd ci
Pop-Location
```

Rerun the bootstrap command to resume a partially prepared plugin checkout. Review any reported local changes before retrying a checkout that the script could not safely update. To check the dependency revisions and patch without building or deploying, run the verifier directly. It reports additional local edits, such as NuGet lockfile changes, as warnings.

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\bootstrap-third-party.ps1 -VerifyOnly
```

Build and deploy locally, then run the Core tests.

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-deploy.ps1
```

1. Runs `bootstrap-third-party.ps1 -VerifyOnly` to verify the plugin and submodule commits, the SevenZip library, and the complete `SharedStatic.cs` patch.
2. Runs `npx.cmd --no-install tsc --noEmit` and `npm.cmd run build` in `frontend`. Vite writes the bundle to `src\TalosLauncher.Host\wwwroot\`.
3. Removes stale workspace bins (`src\TalosLauncher.Host\bin`, `src\TalosLauncher.Core\bin\x64\Debug`, `src\TalosLauncher.Core.Tests\bin\x64\Debug`).
4. `dotnet build TalosLauncher.sln -c Release -p:Platform=x64` -> writes deployed binary directly to `D:\Talos\TalosLauncher.exe` and runs `CleanStaleTalosAssets` target.
5. `dotnet test src\TalosLauncher.Core.Tests\TalosLauncher.Core.Tests.csproj -c Release -p:Platform=x64 --no-build --logger 'console;verbosity=normal'` must pass all Core tests.

### Isolated Verification Build (When `D:\Talos` Is Running)
If the user already has `D:\Talos\TalosLauncher.exe` running, build into a temporary output directory so `D:\Talos` DLLs stay untouched:

```powershell
$outDir = Join-Path $env:TEMP 'talos-verify'
if (Test-Path $outDir) { Remove-Item $outDir -Recurse -Force }
dotnet build TalosLauncher.sln -c Release -p:Platform=x64 "-p:TalosPackagingOutputPath=$outDir"
dotnet test src\TalosLauncher.Core.Tests\TalosLauncher.Core.Tests.csproj -c Release -p:Platform=x64 --no-build --logger 'console;verbosity=normal'
if (Test-Path $outDir) { Remove-Item $outDir -Recurse -Force }
```

### Relocating or Re-Cloning the Local Workspace
No tracked source files or build scripts hardcode the repository path (`scripts/*.ps1` resolve `$root` relative to `$PSScriptRoot`). Runtime user state (`%LocalAppData%\TalosLauncher\`), test deploy output (`D:\Talos\`), and installed app directories remain completely independent of the repo directory.

- **Recommended (clean clone at the new path)**: clone from `origin`, run `.\scripts\bootstrap-third-party.ps1`, run `npm.cmd ci` in `frontend`, then run `.\scripts\build-deploy.ps1`.
- **Moving an existing working directory in-place**: delete cached `obj/`, `bin/`, and `out/` folders (both at repo root / `src/*` and inside `third_party/`) before rebuilding so NuGet and MSBuild regenerate `project.assets.json` with the new folder path.

### Host Smoke Launch Check
```powershell
$env:TALOS_NO_ELEVATE = '1'
$p = Start-Process -FilePath 'D:\Talos\TalosLauncher.exe' -WorkingDirectory 'D:\Talos' -WindowStyle Hidden -PassThru
Start-Sleep -Seconds 4
if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force }
Remove-Item Env:TALOS_NO_ELEVATE -ErrorAction SilentlyContinue
Get-Content 'D:\Talos\logs\app.log' -Tail 20
```

### Frontend-Only UI / Pointer DnD Verification
```powershell
Set-Location frontend
npm.cmd run dev -- --host 127.0.0.1 --port 5173
```
Key UI test hooks exposed in React (`frontend/src`):
- `[data-testid="outer-glass-shell"]`: preview bezel container (`28px` radius, colorless transparent glass)
- `[data-testid="sidebar-planet-icon"]`: `48×48` Talos-II emblem in Left Island
- `[data-testid="sidebar-manage-games"]`, `[data-testid="sidebar-context-menu"]`: opens `AddGameModal` / right-click channel context menu
- `[data-testid="playtime-pill"]`, `[data-testid="game-data-dropdown"]`: top-right `36px` uniform playtime pill and Role/Sanity dropdown
- `[data-testid="addgame-left-dock"]`, `[data-testid="dock-item-<iconName>"]`, `[data-testid="channel-card-<iconName>"]`
- `[data-testid="addgame-drag-ghost"]`, `[data-testid="tools-drag-ghost"]` (portaled to `document.body`, visually clamped to Main Stage Island bounds)
- `[data-testid="quick-tool-rail"]`, `[data-testid="quick-tool-item-<id>"]`, `[data-testid="quick-tool-manage-btn"]`, `[data-testid="tools-left-dock"]`, `[data-testid="tool-dock-item-<id>"]`, `[data-testid="tools-reset-btn"]`
- `[data-testid="built-in-tool-card-<id>"]`, `[data-testid="custom-tool-card-<id>"]`, `[data-testid="custom-tool-url-input"]`, `[data-testid="probe-tool-icon-btn"]`, `[data-testid="custom-tool-name-input"]`, `[data-testid="probe-status-note"]`, `[data-testid="add-custom-tool-btn"]`
- `[data-testid="account-switcher-btn"]`, `[data-testid="account-option-<id>"]` (per-channel `selectedAccountIds`)
- `[data-testid="payload-prompt-pill"]`, `[data-testid="payload-manager-btn"]`, `[data-testid="payload-onboarding-item-<iconName>"]`, `[data-testid="payload-onboarding-download"]`, `[data-testid="payload-onboarding-import"]`, `[data-testid="payload-onboarding-dismiss"]`
- `[data-testid="missing-payload-open-manager"]`, `[data-testid="missing-payload-download-launch"]`, `[data-testid="missing-payload-import"]`
- `[data-testid="modal-backdrop"]`, `[data-testid="modal-close-button"]`, `[data-testid="toast-item"]`

## 6. GitHub Releases and app updates

Pushes and pull requests targeting `master` or `main` build and test the Windows x64 app on GitHub Actions. Documentation-only changes to `README.md`, `AGENTS.md`, and `docs/**` skip these builds. The [workflow](../.github/workflows/windows-release.yml) uploads an installer, update ZIP, and SHA-256 checksum on each successful build. To publish a stable release, update the version consistently across all 5 files (`Directory.Build.props`, `frontend/package.json`, both `version` fields in `frontend/package-lock.json`, fallback `appVersion` in `src/TalosLauncher.Host/MainWindow.xaml.cs`, and `VersionText` in `src/TalosLauncher.Host/TrayMenuWindow.xaml`), verify `build-deploy.ps1`, commit, and push the matching annotated `vX.Y.Z` tag. The workflow requires the tag and product version to match and uses the annotation as the release notes. Write concise Chinese release notes in a UTF-8 (no BOM) file and pass `-F` to `git tag` so Windows PowerShell does not mangle Chinese characters:

```powershell
git tag -a vX.Y.Z -F path\to\release-notes.md
git push origin vX.Y.Z
```

The workflow publishes the host with `-p:TalosReleaseBuild=true` for self-contained `win-x64` output. It also sets `TalosPackagingOutputPath` to keep the build separate from `D:\Talos`. Keep the architecture and self-contained settings on the host so the plugin project references can restore using their own target frameworks. The Inno Setup 6 installer uses the Simplified Chinese message file tracked in the installer directory. [Host project](../src/TalosLauncher.Host/TalosLauncher.Host.csproj)

For `vX.Y.Z`, the release assets are `TalosLauncher-X.Y.Z-win-x64-setup.exe`, `TalosLauncher-X.Y.Z-win-x64-update.zip`, and `TalosLauncher-X.Y.Z-win-x64-update.zip.sha256`. The archive contains application files at its root. The workflow passes the generated ZIP to `AppUpdateTests.ValidatesBuiltReleaseArchive` through `TALOS_UPDATE_PACKAGE_TEST_PATH` before publishing. [Packaging script](../scripts/package-release.ps1)

In the desktop app, open **设置 → 关于项目 → 检查更新**. When a newer stable release is available, **下载、安装并重启** downloads the update ZIP and its checksum from the same GitHub release. The app verifies the checksum before the updater replaces program files and restarts. The shared installer and update payload contains `Resources/ReleaseManifest.json` with release file paths and SHA-256 hashes. Future updates use the old and new manifests to retire unchanged release files through the same backup and rollback as replacements. Update diagnostics are written to `logs/update.log` in the installation directory. The update uses the current Windows account and requires write access to the installation directory.
