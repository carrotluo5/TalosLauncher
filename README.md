# TalosLauncher

TalosLauncher 是面向《明日方舟》和《明日方舟：终末地》的 Windows 启动器。左侧管理区服，右侧集中呈现游戏封面、最新公告和启动操作。你可以在同一个窗口切换区服、选择账号、维护游戏和签到。

![TalosLauncher 主界面，左侧为区服栏，右侧展示游戏封面、资讯和启动按钮](docs/images/launcher-main.webp)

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

## 开发文档

构建、仓库结构、工程约束和发布流程见 [开发文档](docs/DEVELOPMENT.md)。

## 许可证与致谢

项目前端的视觉设计与交互参考鹰角官方启动器。

TalosLauncher 使用 Apache License 2.0。项目复用了 Xel Launcher 和 Hi3Helper.Plugin.Hypergryph 的部分代码和能力，第三方声明见 NOTICE。[LICENSE](LICENSE) · [NOTICE](NOTICE) · [Xel Launcher](https://github.com/lTinchl/Xel-Launcher) · [Hi3Helper.Plugin.Hypergryph](https://github.com/misaka10843/Hi3Helper.Plugin.Hypergryph)

感谢 Google Antigravity 和 OpenAI Codex（GPT）在开发、代码审查和验证中的协助。
