# Agent Quick Guide (`TalosLauncher`)

Read [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) for the complete architecture specification, RPC table, paths, and build and release procedures. Keep player-facing download and usage information in [`README.md`](README.md). Keep detailed engineering notes in the development guide and summarize repository guardrails here.

1. **Permanent WPF Island Clip & Layout Lockstep**: `MainWindow.xaml.cs` (`ApplyIslandClip()`) permanently clips WebView2 to `Rect(12, 12, 94, 716)` (Left Island) and `Rect(116, 12, 1152, 716)` (Main Stage Island) inside `1280×740` (`MainWindow` `1304×764`). **Never** expand `WebView.Clip` over the transparent bezel (WebView2 Runtime 158 turns it black). Any change to sidebar width (`w-[94px]`), gap (`10px`), or shell padding (`12px`) must update `ApplyIslandClip()` identically, and all modals/popups must fit within the clipped islands.
2. **Smooth Modal Fade + Top-Bar Seam Guard**: Keep `ModalShell`'s `0.2s` backdrop opacity fade synchronized with WPF `OuterGlassDimmer` (`SetOverlayMode(Boolean(modal))` `200ms` cubic-out animation in `App.tsx` + `MainWindow.xaml.cs`). Do **not** add `backdrop-filter` to `.hg-glass` / `.hg-glass-btn` top pills (causes Chromium `256px` GPU tile color seam at `x=768px`).
3. **Drag & Drop + Portal Rule**: Inside `WebView2CompositionControl`, use Pointer Events (`onPointerDown` + `window` `pointermove`/`pointerup`), never HTML5 `draggable`. Portal every `position: fixed` drag ghost and context menu to `document.body` so `backdrop-filter` / `transform` ancestors never offset coordinates. Keep sidebar drag ghost & context menus positioned inside their respective clipped islands.
4. **Isolation, Tracked Patch & Build Target**: Never mutate `%LocalAppData%\XelLauncher`, never leave `src\TalosLauncher.Host\bin\` behind, keep upstream `third_party/**` clean outside [`patches/Hi3Helper.Plugin.Core-root-export-delegates.patch`](patches/Hi3Helper.Plugin.Core-root-export-delegates.patch) (run `.\scripts\bootstrap-third-party.ps1` on clean checkouts), and never kill user-owned `XelLauncher` / `Hypergryph Launcher` processes.
5. **Standard Build & Test Command** (PowerShell, using `npm.cmd` / `npx.cmd`):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\build-deploy.ps1
   ```
   Verifies the third-party patch (`-VerifyOnly`), deploys straight to `D:\Talos\TalosLauncher.exe`, and runs all `TalosLauncher.Core.Tests` xUnit tests. For headless host smoke tests, set `TALOS_NO_ELEVATE=1`.
