# TalosLauncher

TalosLauncher 是一款面向《明日方舟》与《明日方舟：终末地》的 Windows 第三方多区服启动器，致力于在一个简洁统一的桌面窗口内完成多区服管理、客户端维护、多账号切换、社区签到与角色状态查看。

[下载最新版本](https://github.com/carrotluo5/TalosLauncher/releases/latest) · [开发文档](docs/DEVELOPMENT.md) · [Apache-2.0 许可证](LICENSE) · [第三方声明](NOTICE)

![TalosLauncher 主界面](docs/images/launcher-main.webp)

## 软件介绍

### 支持的游戏与区服

- **《明日方舟》**：官服、B服，以及插件支持的国际服、日服、韩服独立客户端。
- **《明日方舟：终末地》**：官服、B服、国际服、Google Play、Steam（Steam 渠道支持独立目录直启，也可通过本地导入自备切服资源与其他区服共用目录切换）。

### 核心功能

- **双岛视觉与主题联动**：采用区服侧栏与主舞台分离的双岛圆角窗口布局，封面、主题强调色与官方资讯随所选区服动态切换；支持为单个区服设置本地视频背景，并提供深色原生系统托盘右键菜单。
- **自由管理区服与共用目录切服**：支持在区服管理弹窗中自由拖拽排序、添加或移除渠道。同一游戏的不同区服可共用一份游戏客户端目录；内置三层切服资源引导，支持在线按需拉取或从本地目录导入切服资源（`load/`），并在共用目录切服启动前自动校验资源完整性。
- **右侧快捷工具栏与自定义站点**：内置官方及常用游戏工具入口（《明日方舟》额外内置「企鹅物流」与「路标档案馆」）；支持为各个渠道添加自定义网站工具、隐藏或删除内置站点、在管理弹窗中自由拖拽排序，并支持自动识别网站标题与图标或从本地选择自定义图标。
- **多账号备份与快速切换**：支持为支持的区服备份多组客户端登录会话、设置默认账号，并在每次启动前按需切换账号。
- **客户端下载、维护与进程控制**：集成游戏安装、版本更新、预下载、暂停/继续、文件校验修复与下载缓存清理能力，共用同一安装目录的区服自动同步下载与维护状态；启动游戏后默认保留启动器窗口，支持直接在主界面一键**停止游戏**。
- **社区签到与游戏数据**：集中管理森空岛与 SKPORT 签到，查看支持区服的角色实时状态；顶栏展示本地**周时长**与累计**总时长**，并内置防异常断电损坏的 `.bak` 自动备份与恢复机制。
- **配置迁移**：支持从 Xel Launcher 按需迁移游戏配置、账号备份、游玩时长与本地切服资源，且数据目录完全隔离，不会改动原有配置。

![区服管理与排序界面](docs/images/launcher-channels.webp)

### 系统要求与获取方式

- **运行环境**：Windows 10 22H2 或更高版本（x64），并安装 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/#download)。
- **安装与更新**：前往 [GitHub Releases](https://github.com/carrotluo5/TalosLauncher/releases/latest) 下载最新的 `-win-x64-setup.exe` 安装包即可安装；已安装用户可在软件内打开 **设置 → 关于项目 → 检查更新** 在线拉取、校验 SHA-256 并平滑升级，升级过程会保留用户配置、日志与切服资源。
- **构建与贡献**：仓库结构、工程约束、构建测试与发布流程请参阅 [开发文档](docs/DEVELOPMENT.md)。

## 许可证与致谢

### 开源许可证

TalosLauncher 基于 [Apache License 2.0](LICENSE) 许可证开源。完整的第三方组件版权与许可说明请参阅 [NOTICE](NOTICE)。

> 本项目为社区维护的第三方开源启动器，与鹰角网络（Hypergryph）及 GRYPHLINE 无官方关联。《明日方舟》《明日方舟：终末地》及其相关商标、美术素材与官方资讯版权均归原权利人所有。

### 致谢

- **[Xel Launcher](https://github.com/lTinchl/Xel-Launcher)**（Copyright 2025 lTinchl，Apache License 2.0）：本项目复用了其多区服切服方案、账号备份与切换、社区签到及数据面板等核心能力与实现参考。
- **[Hi3Helper.Plugin.Hypergryph](https://github.com/misaka10843/Hi3Helper.Plugin.Hypergryph)**（Copyright 2025 Collapse Launcher / Misaka10843，MIT License）：提供《明日方舟》与《明日方舟：终末地》客户端下载、增量更新、预下载及文件完整性校验插件能力。
- **Inno Setup 简体中文翻译**（由 Zhenghan Yang (Kira) 维护，源自 [jrsoftware/issrc `is-7_0_2`](https://github.com/jrsoftware/issrc/blob/is-7_0_2/Files/Languages/ChineseSimplified.isl)，Inno Setup License）：为本项目提供简体中文安装向导语言支持。
- **鹰角官方启动器（Hypergryph Launcher）**：本项目前端界面的视觉风格与部分交互体验参考了鹰角官方启动器的设计。
- **开源社区与技术栈**：感谢 .NET、WPF、Microsoft Edge WebView2、React、TypeScript、Tailwind CSS、Zustand、Framer Motion 等上游开源项目及其贡献者。
