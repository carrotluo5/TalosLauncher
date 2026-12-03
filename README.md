# TalosLauncher

A modern, Per-Monitor DPI-ready multi-server launcher for **Arknights** and **Arknights: Endfield**, built with **.NET 10 (x64) + WPF WebView2 + React / TypeScript / Tailwind CSS**.

## Architecture

- `src/TalosLauncher.Core` — Isolated .NET 10 core class library wrapping upstream server-switching, hard-link shared runtime, account switching, game install/update/repair, and non-destructive migration from XelLauncher.
- `src/TalosLauncher.Host` — Lightweight WPF + WebView2 desktop shell with frameless industrial window chrome, system tray integration, virtual host mapping, and JSON-RPC bridge.
- `frontend/` — React 19 + TypeScript + Tailwind CSS v4 + Framer Motion UI inspired by Hypergryph's official launcher and Endfield industrial sci-fi design.

## Setup & Build

1. Clone `misaka10843/Hi3Helper.Plugin.Hypergryph` with submodules into `third_party/Hi3Helper.Plugin.Hypergryph`:
   ```powershell
   git clone --recurse-submodules https://github.com/misaka10843/Hi3Helper.Plugin.Hypergryph.git third_party/Hi3Helper.Plugin.Hypergryph
   ```
2. Build the frontend:
   ```powershell
   cd frontend
   npm.cmd install
   npm.cmd run build
   ```
3. Build and test the .NET solution (x64):
   ```powershell
   dotnet build TalosLauncher.sln -c Debug -p:Platform=x64
   dotnet test src/TalosLauncher.Core.Tests/TalosLauncher.Core.Tests.csproj -c Debug -p:Platform=x64
   ```

## License & Acknowledgments

Licensed under **Apache License 2.0** (see [LICENSE](./LICENSE) and [NOTICE](./NOTICE)).

- Core game switching, runtime management, and account switching logic derived from [lTinchl/Xel-Launcher](https://github.com/lTinchl/Xel-Launcher) (Apache 2.0).
- Game download, update, integrity repair, and launcher manifest integration powered by [misaka10843/Hi3Helper.Plugin.Hypergryph](https://github.com/misaka10843/Hi3Helper.Plugin.Hypergryph) (MIT).
