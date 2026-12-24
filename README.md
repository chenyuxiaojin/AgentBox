# AgentBox 学生版 · 独立的 Claude 桌面

**给本机 AI 的安装入口**　如果学生要你安装此链接里的桌面，请读同一分支的 [AGENTS.md](https://github.com/chenyuxiaojin/AgentBox/blob/student/AGENTS.md)。使用 `student` 分支，运行启动程序，等到桌面实际通过验收。请让学生在本机安装页填写代理端口，别在对话中索取订阅或密码。

**学生直接把这个地址发给能操作本机终端的 AI**

[https://github.com/chenyuxiaojin/AgentBox/tree/student](https://github.com/chenyuxiaojin/AgentBox/tree/student)

如果 AI 只介绍了项目，补一句「请按这个分支的安装说明，帮我在这台电脑上装好并打开桌面」。只会聊天的 AI 无法替你在电脑上安装。

## 打开后的体验

1. **AI 准备电脑。** 启动程序检查 Docker 和 Node.js，缺少时准备安装。第一次使用 Docker Desktop 需要你在系统窗口确认许可、权限，Windows 可能需要启用 WSL 2 并重启。
2. **你选择网络。** 有代理就填本机混合端口。只有订阅或还没代理，安装页会分别给出客户端配置方法与选择建议。全程用你自己的服务，不经过老师的机器。
3. **自动进入桌面。** 安装程序通过代理检测后构建桌面，按出口所在地区选择语言和时区。等图形界面、联网及应用都检查通过，浏览器会打开这套桌面。
4. **在新桌面里登录。** 看到 AgentBox 的黑猫壁纸后，就可以打开 Claude Desktop、Claude Code、Google Chrome、Claude Duet 网页入口和 Update Claude。Chrome 首次打开会自动下载 Claude in Chrome。请在里面登录自己的账号。

左上角的应用菜单可以搜索程序，旁边的文件夹和终端按钮可以直接打开项目目录和命令行。桌面的 Claude Code 入口会在项目目录里启动，并启用 Chrome 集成。默认项目目录是本环境的 `/config/projects`，不会自动共享电脑上的文件。

![AgentBox 学生版实机截图，Night Shift 黑猫桌面与 Claude、Chrome、项目入口](docs/student-desktop.png)

截图使用英语环境。菜单语言和时区会跟随代理出口地区，桌面图标按窗口大小排列。

首次打开 Claude Desktop 时，可能会看到 **Choose password for new keyring**。这是新桌面用来保管登录信息的钥匙环。请自己设置一个独立密码，在 Password 和 Confirm 两栏输入相同内容后点 Continue。以后提示解锁时使用这个密码。不要填写电脑开机密码，也不要把任何密码交给 AI。

以后双击电脑桌面的 **AgentBox Student**。日常沿用同一个环境，文件、登录资料和配置保存在本机。按需给另一个账号新建环境，原来的仍保留。不会因为网络错误或登录问题自动换号、重置或删除。

## 想自己安装

建议 macOS（Apple 芯片或 Intel）或 Windows 10/11 64 位，使用 Docker Desktop 的 Linux 引擎。建议电脑有 16 GB 内存，给 Docker 分配 6–8 GB，首次构建预留 15 GB 以上磁盘空间。下载镜像需要能访问 GitHub、GHCR、LinuxServer 和官方软件源。

```sh
git clone --branch student --single-branch --depth 1 https://github.com/chenyuxiaojin/AgentBox.git AgentBox-Student
cd AgentBox-Student
```

- Mac 双击 `mac/start.command`，或在终端运行 `bash mac/start.command`。
- Windows 双击 `windows\start.bat`，或在 PowerShell 运行 `.\windows\start.bat`。
- 没有 Git 可以[下载这个分支的 ZIP](https://github.com/chenyuxiaojin/AgentBox/archive/refs/heads/student.zip)，解压到固定目录。请保留整个目录，特别是隐藏的 `.agentbox`。

首次下载可能需要几分钟到几十分钟。请保留安装终端、Docker 和代理进程。未完成时重跑同一入口即可，不要再克隆一份。

### 网络怎么选

- **已有代理**　打开客户端，找到「Mixed Port / 混合端口」。例如客户端显示 `7890` 就只填 `7890`。这个端口需同时支持 HTTP 和 SOCKS5。本机以外仅接受你授权的局域网 IPv4 代理，例如 `192.168.1.10:7890`。
- **已有订阅**　推荐使用 [Clash Verge Rev 官方客户端](https://github.com/clash-verge-rev/clash-verge-rev/releases)，订阅只在客户端里导入。选择稳定的全量代理线路，关闭该出口的直连回退。客户端自身不提供订阅。
- **还没代理**　优先使用学校或机构提供的授权网络服务。自行选择时，确认它能提供稳定的独立出口、全量转发和可用的 DNS。不要把登录信息交给不明免费节点。可以先退出，准备好之后重新打开。

本项目不需要把整台电脑切成系统代理，也不会主动改系统 DNS、默认网关或代理软件规则。Docker 必须能连接所填端口。无需为此把代理开放给整个局域网。

## 日常操作

Mac 在 `mac` 里双击同名 `.command`，Windows 在 `windows` 里双击同名 `.bat`。已安装 Node.js 22 或更高版本时，AI 也可在项目根目录用下表命令。没有系统 Node 时可把 `node agentbox.mjs` 换成 `bash mac/run.sh` 或 `.\windows\startup.ps1`。

| 要做的事 | 双击入口 | AI 可运行的命令 |
| --- | --- | --- |
| 打开当前桌面 | start | `node agentbox.mjs start` |
| 更换代理或刷新地区 | config | `node agentbox.mjs setup` |
| 验收桌面、网关和应用 | check | `node agentbox.mjs verify` |
| 停止并保留数据 | stop | `node agentbox.mjs stop` |
| 更新 Claude 和浏览器 | update | `node agentbox.mjs update` |
| 用当前代码修复容器 | repair | `node agentbox.mjs repair` |
| 备份数据后重建镜像 | rebuild | `node agentbox.mjs rebuild` |
| 主动新建空白环境 | new-instance | `node agentbox.mjs new --name second` |
| 查看环境和运行状态 | | `node agentbox.mjs list` |
| 切回原环境 | | `node agentbox.mjs start --name default` |

普通启动不更新软件，不清除文件。改配置、修复和重建前请保存工作。`/config` 是独立的持久数据卷，默认项目放在 `/config/projects`。容器系统目录里的手动修改可能随重建而丢失。重建备份在 `.agentbox/backups`，可能包含登录资料，勿上传、发给 AI 或共享。

旧版学生桌面要换成 AgentBox 的 Night Shift 黑猫主题，请先保存工作，更新当前 `student` 分支，再运行一次 `repair`。它会重启桌面，沿用当前账号的数据卷。已经换过的个人壁纸、自己布置的面板会尽量保留。

## 隔离范围

- 每个环境用两只容器。`net` 负责透明代理和防火墙，`desktop` 共享它的网络空间。桌面正常上网和 DNS 交给指定代理。默认阻止直连、访问本机其他服务和私网，代理中断不自动切直连。上游代理收到流量后如何处理取决于你的服务和分流规则。
- 安装器、下载仓库、拉取 Docker 底座镜像和连接代理本身仍使用学生电脑的网络。网关不能改变上游的路由，也不提供匿名保证。运行时会经代理访问地区查询服务与联网检测站点。
- 只在 `127.0.0.1` 发布桌面端口。桌面没有额外的登录口令，同台电脑上的其他用户或程序可能访问。浏览器和桌面之间可以传递剪贴板。建议在个人电脑上使用，用完停止。Linux 应用沿用上游容器内的沙箱选项与本地密钥环方案。
- 默认不共享学生的文件夹、SSH、宿主机执行权限或 Docker 控制接口。主动启用目录共享或 Hostrun 会扩大可访问范围。详见[架构与高级操作](docs/architecture.md)。
- 每次启动根据代理出口位置设置系统语言、时区及 Chrome 语言偏好。多语言地区使用预设的地区默认语言。网页和第三方应用可能沿用账号偏好或自身支持的语言。
- Claude 账号、服务可用地区和订阅权益由服务提供方决定。Duet 是网页入口。依赖嵌套虚拟化的功能（如部分 Cowork 场景）不在容器验收范围内。

## 出处和许可

学生版由 [chenyuxiaojin](https://github.com/chenyuxiaojin) 基于 [jidouqie 的 GoldCage 原始提交](https://github.com/jidouqie/goldcage/tree/8afb9f0be5236e43caec82423930ef809fff234c) 二次开发。保留原作者「吉豆茄」的桌面、网页与终端署名。

Required Notice: Copyright 2026 jidouqie (https://github.com/jidouqie)

沿用 [PolyForm Noncommercial License 1.0.0](LICENSE)。请遵守非商业许可，商业使用请先联系原作者取得授权。[原版形象素材](docs/assets/README.md)另有说明。Docker Desktop、LinuxServer Webtop、Selkies、sing-box、Node.js、Claude 系列与 Chrome 等第三方软件适用各自的许可和服务条款。
