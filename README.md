# TalosLauncher

TalosLauncher 是面向《明日方舟》和《明日方舟：终末地》的 Windows 启动器。左侧管理区服，右侧集中呈现游戏封面、最新公告和启动操作。你可以在同一个窗口切换区服、选择账号、维护游戏和签到。

![TalosLauncher 主界面，左侧为区服栏，右侧展示游戏封面、资讯和启动按钮](docs/images/launcher-main.webp)

*桌面版实拍，已遮盖游玩时长。*

## 下载与安装

在 [GitHub Releases](https://github.com/carrotluo5/TalosLauncher/releases/latest) 下载最新的 `-win-x64-setup.exe` 安装包。需要 Windows 10 22H2 或更高版本，并安装 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/#download)。

首次安装使用 `setup.exe`。已安装的用户可打开 **设置 → 关于项目 → 检查更新**。发现新版本后，选择 **下载、安装并重启**，启动器会从 GitHub 下载更新 ZIP，校验 SHA-256，再替换程序文件。更新会保留用户配置、日志和切服资源。

## 界面与功能亮点

- **双岛窗口与游戏主题**。区服侧栏和主画面各有独立布局。封面、主题强调色和资讯随区服切换，也可以为单个区服设置本地视频背景。
- **拖拽管理区服**。在侧栏直接调整顺序，在区服管理中拖入新渠道或拖出移除入口。可点击的控件悬停时显示手形光标。
- **账号与游戏维护**。为支持的区服备份账号并选择启动账号。启动区会显示下载或修复进度，支持的渠道可预下载、暂停和继续下载。共用安装目录的区服会同步下载状态。
- **签到与游戏数据**。集中管理森空岛与 SKPORT 签到，查看支持区服的角色数据及本地游戏时长。
- **配置迁移**。按需导入 Xel Launcher 的游戏配置、账号备份、游戏时长和切服资源。

## 《明日方舟：终末地》Steam 渠道

1. 在 Steam 中安装游戏。右键游戏，选择 **管理 → 浏览本地文件**，找到包含 `Endfield.exe` 的游戏根目录。
2. 在 TalosLauncher 左下角打开 **管理 / 排序游戏区服**，添加 **明日方舟：终末地（Steam）**。选中 Steam 入口，打开右下角 **更多操作 → 游戏设置与目录**，将 **游戏安装根目录** 设置为上一步的目录并保存。
3. 若与其他区服共用安装目录，将与当前版本匹配的 Steam 切服资源放到 `TalosLauncher.exe` 同级的 `load\EndSteam`。已有资源目录也可在 **设置 → 切服资源 (load/) → 从本地目录导入** 中导入，选择包含 `EndSteam` 的父目录 `load`。
4. 关闭正在运行的游戏，回到 TalosLauncher 的 Steam 入口点 **开始游戏**。共用目录切服时，TalosLauncher 会用本地资源替换游戏目录中的渠道文件，再运行 `Endfield.exe`。使用独立的 Steam 安装目录且未提供切服资源时，会直接尝试启动现有客户端。

Steam 负责该渠道的下载、更新和文件完整性校验。Steam 切服资源需自备，`EndSteam` 中应包含 `gfsdk.dll`、`glextra.dll`、`glfoundation.dll`、`HGP.dll`、`steam_api64.dll` 和 `steam_appid.txt`。

![添加与排序游戏渠道界面，其中包含《明日方舟：终末地》Steam 入口](docs/images/launcher-channels.webp)

## 本地开发

技术栈为 .NET 10、WPF、WebView2、React 19、TypeScript 和 Tailwind CSS 4。开发环境需要 .NET 10 SDK、Node.js 22、Git 和 WebView2 Runtime。

首次克隆后，在仓库根目录运行以下命令。

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\bootstrap-third-party.ps1
Push-Location frontend
npm.cmd ci
Pop-Location
```

运行以下命令验证插件依赖、构建前端、部署 Release x64 到 `D:\Talos\TalosLauncher.exe` 并运行 Core 测试。

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-deploy.ps1
```

仅调试前端时，在 `frontend` 目录运行 `npm.cmd run dev -- --host 127.0.0.1 --port 5173`。在 WPF 宿主中加载该开发服务器可设置 `TALOS_DEV_URL=http://127.0.0.1:5173`。

### 仓库目录

| 路径 | 用途 |
| --- | --- |
| [frontend/](frontend/) | React 界面、Zustand 状态和 WebView2 RPC 客户端 |
| [src/TalosLauncher.Host/](src/TalosLauncher.Host/) | WPF 宿主、窗口、托盘和 RPC 入口 |
| [src/TalosLauncher.Core/](src/TalosLauncher.Core/) | 游戏、账号、签到、迁移和启动器更新逻辑 |
| [src/TalosLauncher.Core.Tests/](src/TalosLauncher.Core.Tests/) | xUnit 测试，覆盖配置隔离、游戏维护和更新包校验等 |
| [scripts/](scripts/) · [installer/](installer/) | 依赖初始化、本地构建、发布打包和安装器 |

<details>
<summary>工程约束与接口索引</summary>

### WPF 双岛、遮罩与拖拽

| 项目 | 约束 |
| --- | --- |
| 宿主窗口 | `1304 × 764`，无边框透明窗口，`ResizeMode="CanMinimize"` |
| 外壳 | `OuterGlassShell` 与 `OuterGlassDimmer` 使用 `12px` 外边距及 `28px` 圆角 |
| WebView2 | `1280 × 740`，`ApplyIslandClip()` 固定裁剪为侧栏 `Rect(12,12,94,716)` 和主岛 `Rect(116,12,1152,716)`，两岛圆角均为 `16px` |
| React 布局 | `12px` 内边距、`94px` 侧栏和 `10px` 间隔。调整布局时同步更新 `MainWindow.xaml.cs` 的裁剪坐标 |
| 弹窗 | 弹窗与右键菜单放在岛内。`ModalShell` 的 `200ms` 渐变与 `OuterGlassDimmer` 配合，`App.tsx` 打开或关闭弹窗时调用 `window.setOverlayMode` |

WebView2 Runtime 158 可能在透明外壳处绘制黑底。创建 WebView2 环境之前设置 `WEBVIEW2_DEFAULT_BACKGROUND_COLOR=00FFFFFF`，保留控件的透明背景和双岛裁剪。`.hg-glass` 和 `.hg-glass-btn` 使用均匀半透明填充，避免 `backdrop-filter` 在顶栏产生 GPU 分块接缝。

区服排序使用 Pointer Events。固定定位的拖影和右键菜单通过 `createPortal(..., document.body)` 渲染。拖影限制在所在岛内，落点以真实指针坐标判定。失焦、指针取消或丢失捕获时结束拖拽。

### 依赖与运行数据

- 执行 `.\scripts\bootstrap-third-party.ps1 -VerifyOnly` 可检查 Hypergryph 及子模块提交、`7z.dll` 和 [GC 委托保活补丁](patches/Hi3Helper.Plugin.Core-root-export-delegates.patch)。如初始化中断，可重跑初始化命令。固定提交由脚本维护。
- 用户配置和 WebView2 数据位于 `%LocalAppData%\TalosLauncher`。游戏切服资源在程序目录下的 `load\`，日志在 `logs\app.log`。从 Xel Launcher 迁移时保留原目录。
- 游戏缓存清理沿用安装目录维护锁。启动账号由前端和宿主共同校验。修改相关逻辑前请阅读 [AGENTS.md](AGENTS.md) 中的配置隔离与进程约束。

### WebView2 RPC

[BridgeDispatcher.cs](src/TalosLauncher.Host/Bridge/BridgeDispatcher.cs) 提供完整的 RPC 方法列表。[types.ts](frontend/src/bridge/types.ts) 定义前端使用的请求和返回类型。

| 范围 | 接口示例 |
| --- | --- |
| 启动与窗口 | `app.getBootState`、`app.openExternal`、`window.setOverlayMode`、`dialog.pickFolder` |
| 启动器更新 | `app.checkUpdate`、`app.prepareUpdate`、`app.installUpdate` |
| 游戏与媒体 | `games.listChannels`、`games.launch`、`games.startUpdate`、`games.pauseUpdate`、`games.startRepair`、`media.refresh` |
| 账号与切服资源 | `accounts.getState`、`accounts.switch`、`payloads.update` |
| 设置、签到与游戏数据 | `settings.get`、`migration.import`、`sign.getSkyland`、`sign.getSkport`、`dashboard.refresh` |

宿主通过 `game:statusChanged`、`game:mediaUpdated`、`game:operationProgress`、`payload:progress`、`sign:progress`、`dashboard:updated`、`window:stateChanged` 和 `app:toast` 向前端推送事件。

`app.talos.local` 加载程序目录的 `wwwroot`，`icons.talos.local` 加载 `Resources\Icon`，`covers.talos.local` 和 `media.talos.local` 分别由 TalosLauncher 用户数据目录的 `GameCovers` 和 `CustomMedia` 提供内容。

### 命令行与环境变量

| 参数 | 用途 |
| --- | --- |
| `--skyland-auto-sign` | 执行森空岛签到后退出 |
| `--skport-auto-sign` | 执行 SKPORT 签到后退出 |
| `--elevate` | 请求以管理员权限运行 |
| `TALOS_NO_ELEVATE=1` | 跳过自动申请管理员权限 |
| `TALOS_DEV_URL` | 指定 WebView2 加载的前端开发地址 |

</details>

## 版本发布

推送到 `master` 或 `main` 时，[GitHub Actions](.github/workflows/windows-release.yml) 会构建并测试 Windows x64 版本，上传安装包、更新 ZIP 和 SHA-256 校验文件。

发布正式版本时，在 [Directory.Build.props](Directory.Build.props) 中更新 `Version`，提交后推送对应的 `vX.Y.Z` 标签。工作流会核对标签和版本号，并将构建产物上传到 GitHub Release。

## 许可证与致谢

TalosLauncher 使用 Apache License 2.0。项目复用了 Xel Launcher 和 Hi3Helper.Plugin.Hypergryph 的部分代码和能力，第三方声明见 NOTICE。[LICENSE](LICENSE) · [NOTICE](NOTICE) · [Xel Launcher](https://github.com/lTinchl/Xel-Launcher) · [Hi3Helper.Plugin.Hypergryph](https://github.com/misaka10843/Hi3Helper.Plugin.Hypergryph)
