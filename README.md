# AgentBox Claude

在 Mac 上使用独立的 Claude 桌面。装好后，双击 Mac 桌面的 **AgentBox Claude** 图标就能进入。日常使用无需打开管理台或终端。

## 第一次使用

把下面这句话复制给**能在你 Mac 上安装软件、执行命令的 AI 助手**（例如 Codex 或 Claude Code）。单独打开 GitHub 链接只会显示说明。

> 请帮我在这台 Mac 安装 https://github.com/chenyuxiaojin/AgentBox 的 main 分支，按 AGENTS.md 准备环境，在桌面生成「AgentBox Claude」图标，验证后直接打开。保留已有数据，不改系统代理。

1. AI 助手会准备 Docker Desktop 和 Node.js，创建桌面并检查 Claude 桌面版和 Claude Code。首次下载可能需要 10–30 分钟或更久。
2. 如果助手问你要端口，打开自己的代理软件，找「混合端口 / Mixed Port」。只提供端口数字。不要把订阅、密码或密钥发给助手。系统授权、许可和 Claude 登录请自己完成。
3. 看到 Claude 桌面后即可使用。下次双击 **AgentBox Claude**，它会按需唤起 Docker Desktop 并打开原来的桌面。装有 Chrome 时优先使用独立窗口，其他情况使用默认浏览器。

关闭窗口后桌面可在后台继续运行。不要删除安装目录。图标丢失时，让助手在原目录运行 `node manager/app.mjs shortcut`。如果首次下载中断，让助手在原目录重新运行安装脚本，会复用已创建的数据并检查 Claude Code 能否启动。

新桌面默认内存上限为 4 GB。默认不共享 Mac 文件夹，也不开启 Mac 远程登录或 hostrun。代理端口由你选择，是否启用额外的断网保护请看下方「实例级断网保护」。

基于 [GoldCage 金丝笼](https://github.com/jidouqie/goldcage/tree/8afb9f0be5236e43caec82423930ef809fff234c) 的非商业衍生版。原作者 **jidouqie（吉豆茄）**，本分支由 chenyuxiaojin 二次开发。保留原始提交历史、原作者署名和 [PolyForm Noncommercial 1.0.0](LICENSE)。

Required Notice: Copyright 2026 jidouqie (https://github.com/jidouqie)

## 需要共享文件夹、换线路或管理多个桌面时

在安装目录的 `mac` 文件夹里双击 [管理台.command](mac/管理台.command)。如果不知道安装目录在哪里，可以请安装助手帮你打开管理台。管理台只监听本机，通过启动器打开，地址栏里的裸地址不含管理授权。无需 npm install。

1. 点「添加代理」，填写线路名和本机混合端口，或局域网 IPv4:端口。无需订阅链接。两种协议分别通过代理请求 www.gstatic.com/generate_204，均通过才保存。此检测验证从 Mac 连通测试站点，不保证 Docker 内能连通或 Claude 可登录。
2. 点「新建实例」，选择线路并输入名称。首次建议使用 default。等待构建完成后点「打开桌面」。各实例独立分配本机端口和数据卷。
3. 更换线路前保存工作，停止对应实例，选择「切换代理」再启动。添加新线路不会更改运行中的实例，同一地址重新保存可改名。桌面时区在运行时读取。
4. 需要在 Claude 里选取 Mac 文件夹时，使用桌面卡片上的「共享 Mac 文件夹」。每台桌面独立设置，新桌面默认关闭。
5. 管理台后台服务在关闭浏览器后仍会运行，重新双击启动器可以再次进入。若异常中断留下 .manager/action.lock，先确认其中进程已退出且没有构建或启动任务，再移除该锁文件。

代理和本机管理会话保存在 Git 忽略的 .manager/、.env、proxy/sing-box.json 和 instances/。请勿把本地工作目录直接打包分享。请使用 Git 仓库链接。

### 怎么让 Claude 选到 Mac 上的文件夹

1. 在 Mac 上双击 [管理台.command](mac/管理台.command)，打开目标桌面卡片上的「共享 Mac 文件夹」。勾选需要的项目。缺少「项目」文件夹时，可在 Mac 的个人文件夹里先创建同名目录，再重新打开选择窗口。
2. 保存正在编辑的内容，点「开启并重启桌面」。只重启这一台桌面。已停止的桌面会在下次启动时应用设置。
3. 在 Claude 的 Code 模式保持 Local，点输入框左下角的文件夹图标（可能显示 Sin carpeta），在左侧选「Mac 桌面」「Mac 下载」或「Mac 项目」，再选具体的项目文件夹。也能从 AgentBox 桌面的「Mac 文件夹」打开。

<details>
<summary>看图找开关和文件夹</summary>

在自己桌面卡片的右边找「共享 Mac 文件夹」。图中使用示例线路，你不需要修改代理。

![管理台里的共享开关和调整范围按钮](docs/assets/share-switch.png)

在 AgentBox 里，左侧「Mac 桌面」对应你的苹果电脑。上方英文 Desktop 打开的是 AgentBox 自己的桌面。

![文件管理器侧栏里的 Mac 桌面、Mac 下载、Mac 项目](docs/assets/mac-folders.png)

</details>

| Mac 文件夹 | 文件选择器 | 在 AgentBox 里的路径 |
| --- | --- | --- |
| `~/Desktop` | Mac 桌面 | `/workspace/Desktop` |
| `~/Downloads` | Mac 下载 | `/workspace/Downloads` |
| `~/项目` | Mac 项目 | `/workspace/code` |

**请只勾选愿意共享的目录。** 桌面里的程序能读写所选目录中的原文件，删除也会直接影响 Mac。点「调整范围」可以单独取消某一项。关掉总开关会移除这些入口，Mac 原文件仍保留。安装目录位于共享范围内时，AgentBox 会在共享视图中隐藏自己的安装目录。

文件夹共享不需要打开 Mac 远程登录，也不会开启 hostrun。已经单独授权的 hostrun 仍可按当前 Mac 用户的权限执行命令，关闭共享不会撤销这项权限。切换共享时，已配对的 hostrun 会更新路径换算。

### 命令行

在仓库根目录执行。下方端口仅为示例，按本机实际配置替换。

```sh
bash mac/install.sh --proxy 7890
node manager/app.mjs status
node manager/app.mjs desktop
```

安装命令自带线路检测，已有默认桌面或只保存了一条线路时可直接运行 `bash mac/install.sh`。有 Homebrew 时，脚本会按需安装缺少的 Docker Desktop 和 Node.js。没有 Homebrew 时由助手按 [AGENTS.md](AGENTS.md) 处理缺少的依赖。若下载失败，请检查 Docker 能否拉取镜像、混合端口是否对 Docker 可达和磁盘空间，然后复用原配置重试。

`node manager/app.mjs desktop` 打开默认桌面，`node manager/app.mjs open` 打开管理台。另开实例可用 `node manager/app.mjs install --proxy 7890 --name work`，不会替换默认桌面的图标。


### 桌面与登录状态

桌面沿用 AgentBox 的猫咪壁纸和图标。升级会移除旧版自动生成的横幅及说明文件，并保留用户修改过的说明文件和自选壁纸。

Claude Desktop 通过 GNOME 钥匙环保存登录所需的凭据。AgentBox 在空白桌面首次启动时自动创建钥匙环，登录桌面和打开 Claude 时自动解锁。已有用户自建的钥匙环沿用原密码，升级不会重置或删除它。

自动解锁使用每个实例单独生成的随机密钥，放在数据卷内的 /config/.local/state/agentbox/login.key，仅允许桌面用户读写。能读取完整数据卷的人也能取得这把密钥。请将整个数据卷和备份当作登录凭据保管，迁移时连同 /config/.local/share/keyrings 一起保留。

在镜像构建完成后，可以运行 `bash tools/test-desktop.sh` 进行离线测试。测试仅使用临时容器和模拟凭据，覆盖旧桌面迁移、并发启动、重开会话、用户自建钥匙环保留和解锁失败提示。

### 实例级断网保护

管理台和 `node manager/app.mjs status` 中标有「代理已锁定」的实例，使用 [隔离配置](compose.isolated.yaml)。启动和停止都要使用该实例的 `--env-file`。保留其中的 `COMPOSE_FILE` 和 `AGENTBOX_EGRESS_LOCK`。锁定后管理台禁止切换线路。若漏载隔离文件或代理地址与锁定值不一致，启动会失败。

- 桌面和 sing-box 共用一个没有普通网卡的网络空间。访问公网的 TCP 和 DNS 都经过同一条隧道。上游故障时请求失败，网关退出时公网路由随隧道一起消失。禁止直连内网、外部 IPv6 和 DNS 以外的 UDP，依赖这些通道的应用可能无法使用。
- 桌面的外侧中继连接 Docker 网桥。它只允许向指定的宿主机代理端口发起连接，以及回复本机打开的桌面页面。过滤规则只装在中继容器里。外网中断时仍可通过本机页面操作桌面。若单独重建了内部网络容器 `local` 导致页面无法打开，请在管理台停止并重新启动该实例。
- 保护范围是桌面运行时。所选端口上运行的代理需要自行保证没有备用直连线路。锁定端口无法验证外部代理背后的运营商。管理台探测、镜像构建和 Docker 下载均在桌面外执行。

运行 `bash tools/test-isolation.sh default` 或将 `default` 替换为已锁定的实例名，可用空白副本测试上游中断、网关停止与崩溃、重启和恢复。脚本复用已安装的镜像与只读线路配置，在独立的 Docker 项目中创建临时卷，使用本机随机端口，不挂载真实桌面数据。需要本机 Docker、Compose、jq、uuidgen 和 curl。测试会通过所选线路访问 Cloudflare 检查出口，并在结束时清理自己的临时项目。

## 原版脚本入口及运行边界

启动 Docker Desktop，双击 [启动](mac/start.command)，首次输入本机支持 HTTP 和 SOCKS5 的混合代理端口。浏览器打开 http://127.0.0.1:13100 。桌面本身没有登录保护，请勿对外转发。Claude 账号需在桌面中自行登录。

双击 [新建实例](mac/new-instance.command) 可配置另一条线路和独立的数据卷。端口从 13101 起分配。用 [停止](mac/stop.command) 选择要关闭的实例。各实例使用独立的项目名和默认数据卷。手动设置共享目录后，映射到同一路径的文件会互通。

每次桌面容器启动时，经该实例网关请求 ipwho.is，失败时尝试 ipinfo.io。查询方可见出口 IP。按返回的时区设置系统时间，按国家或地区选择默认语言和 Chrome 语言。IP 无法确定个人语言，多语言地区采用预设值，其他地区尝试系统语言表。无法确定可用地区时停止桌面初始化。切换代理线路后先停止再启动，直接刷新网页不会重新定位。分流规则可能使查询服务与 Claude 看到不同的出口。

可选的 hostrun 沿用 [上游说明](docs/architecture.md#9-宿主机通道hostrun可选)。默认不配置 Mac 远程登录。授权后舱内程序能以你的用户身份在 Mac 执行任意命令，无逐次确认。只向信任的实例授权。

### 在已锁定代理的桌面启用 hostrun

在 Mac 项目根目录运行以下命令。用实例名替换 `default` 即可指定另一台桌面。需要该桌面已运行、使用 Docker 命名数据卷，Mac 已开启远程登录并装有 tmux。

| 操作 | Mac 命令 |
| --- | --- |
| 给选定的桌面授权 | `bash tools/hostrun.sh enable default` |
| 在 Mac 上跑一次系统查询确认连接 | `bash tools/hostrun.sh status default` |
| 用空白副本验证断网时 SSH 通道仍独立可用，不登录 Mac | `bash tools/test-isolation.sh default --hostrun` |
| 撤销专用 SSH 密钥、关闭通道 | `bash tools/hostrun.sh disable default` |

启用后，原版 `hostrun` 通过独立的 Unix 套接字和中继连接 Mac 本机 SSH。中继只允许连接 Mac 的 22 端口。专用公钥只接受本机来源，禁止 SSH 端口转发和代理转发。配置保存在实例数据卷及该实例的 Compose 配置中。安装脚本不会修改 Mac 的代理、登录项、shell 启动文件或个人目录挂载。撤销不会终止已在 Mac 上启动的后台任务。

在容器终端输入 `hostrun -H 'uname -sm'` 可确认执行环境。用 `hostrun -C '/Users/用户名/项目目录' '命令'` 直接操作 Mac 上指定的项目。Claude Code 新会话可读取容器内的使用说明。Mac 文件不会自动出现在容器的文件选择器中。

**权限范围**　Claude 客户端的普通网络连接仍由网关控制。hostrun 命令可以访问 Mac 用户有权读写的文件和本机网络，断网保护对这些命令无效。把 Claude 登录、会话和 API 请求留在容器是使用约定。拥有任意 Mac 命令执行权的程序也能另行发起网络请求。

[上游原始文档](UPSTREAM.md) 中固定美区、端口及项目名等描述对应原版。本分支在 Mac 上验证，Windows 脚本未经验证。
