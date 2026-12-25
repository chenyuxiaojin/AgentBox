# 在 Mac 上管理 AgentBox Claude

日常入口是 **AgentBox Claude → 右上角设置**。第一次安装请从[项目首页](../README.md)开始。已经用旧学生版安装过、原目录里存在 `.agentbox/*.json` 时，沿用[旧学生版流程](portable.md)。

## 安装与打开

把仓库放在固定目录。以下命令在仓库根目录执行。安装向导会询问本机混合端口，已有默认桌面时复用原账户卷和已有配置。

```sh
bash mac/install.sh
node manager/app.mjs status
```

- 已知本机混合端口时，可用 `bash mac/install.sh --proxy 7890`。数字仅为示例。缺少 Homebrew 或系统依赖时，按 [AGENTS.md](../AGENTS.md) 处理。
- `node manager/app.mjs desktop` 打开默认桌面。图标丢失时在原目录执行 `node manager/app.mjs shortcut`。关闭窗口会结束本次设置会话，容器可在后台继续运行。请从图标重新进入，避免收藏临时网址。
- 应用或首次下载不完整时，在原目录重新运行安装。安装器在隔离桌面内以普通用户下载 Claude Code 原生文件，核对官方清单的 SHA-256 后才执行版本检查。已安装的启动程序会保留。重新安装无需把订阅或凭据发给任何人。

## 多桌面管理台

只有管理多套环境或处理桌面无法启动时才需要它。可从「设置 → 多桌面管理台」进入，也可在安装目录双击 [管理台.command](../mac/管理台.command) 或运行 `node manager/app.mjs open`。

- 添加代理时先检测 HTTP 和 SOCKS5。新桌面使用本机混合端口。另建桌面也可执行 `node manager/app.mjs install --name work --proxy 7890`。每个桌面分配独立端口和数据卷，额外桌面不会另建 Mac 图标。
- 新桌面在窗口设置里切换本机端口，先检测，再重建当前桌面的连接。旧版手工锁定的线路禁止改写。旧版未锁定的桌面可在管理台停机后更换原有线路。
- 管理台只监听本机，关闭页面后后台进程仍可能运行。若意外中断留下 `.manager/action.lock`，先确认记录的进程已退出，且没有构建、备份和启动任务。

## 文件夹与备份

勾选共享并确认重启后，从 Claude 的文件选择器进入 `/workspace`。侧栏也能找到已开启的 Mac 目录。

![文件管理器中的 Mac 桌面、下载和项目](assets/mac-folders.png)

- Mac 的「项目」指个人文件夹里的 `~/项目`。没有该目录时可先在 Finder 新建。预设开关不会接管自定义路径或把符号链接当作共享目录。
- 共享允许读写和删除所选目录内的原文件。主安装目录位于共享文件夹内时，Mac 版会遮住该安装目录。请勿把其他安装、密钥或备份放入共享范围。
- 「设置 → 检查、更新与修复 → 备份数据」会短暂停止本桌面，离线只读挂载原数据卷，验证归档可读后恢复。备份位于 `.manager/backups/`，包含登录资料和桌面用户文件。共享目录、系统目录及本机安装配置须另外保留。
- 「修复桌面」用本地镜像重新创建桌面容器，复用原数据卷。系统目录内自行安装的应用可能丢失。先保存工作并备份。备份和修复只支持使用原命名数据卷的桌面。
- GNOME 钥匙环保存 Claude 登录所需的凭据。空白桌面自动创建并解锁，用户自建的钥匙环沿用原密码。每个实例的解锁密钥保存在卷中的 `/config/.local/state/agentbox/login.key`，迁移时一并保留 `/config/.local/share/keyrings`。能读取完整卷的人也能取得密钥。
- 不要分享本机安装目录、`.manager/`、`.env`、`proxy/sing-box.json`、`instances/`、数据卷或备份。分发时只发仓库链接。

## 断网保护的范围

新装桌面使用[隔离配置](../compose.isolated.yaml)。启动、重启和停止都必须使用这一实例原有的配置。保留 `COMPOSE_FILE` 和 `AGENTBOX_EGRESS_LOCK`。代理地址、端口或隔离配置不匹配时，启动器会拒绝进入。

1. 桌面和 sing-box 共用没有普通网卡的网络空间。公网 TCP 和 DNS 都经过隧道。网关退出后公网路由随隧道消失。外部 IPv6、直接访问内网、DNS 以外的 UDP 等可能不可用。
2. 中继只可向指定的本机代理端口发起连接，并回复本机打开的桌面页面。上游故障时桌面无法联网，本机画面仍可用。过滤规则设在容器内部。请自行确认代理客户端没有配置直连备用线路。
3. 系统依赖、Docker 镜像下载和本机检测在桌面之外执行。检测通过同一个混合端口访问 gstatic，必要时改用 Cloudflare 作为检测站点，保持原代理。检测结果不代表 Claude 账户登录成功。
4. 启动时，地区查询可能通过网关访问 ipwho.is 或 ipinfo.io。服务方能看到出口 IP。界面语言还会受应用、系统和账户偏好影响。此处不提供持续的公网出口监测。
5. 桌面服务和设置窗口只在本机回环地址开放。设置窗口使用一次性入口，操作权限保存在页面内存中。桌面画面和设置分属不同端口。不要向公网转发这些端口。具有本机或 Docker 管理权限的人仍可访问容器数据。

## 可选的本机执行 hostrun

仅在确实需要让桌面里的程序以你的 Mac 身份运行任意命令时开启。需要已启动的锁定桌面、Docker 命名数据卷、本机远程登录、tmux 和 jq。AgentBox 不会替你开启 Mac 的系统远程登录。

点「设置 → 本机执行 hostrun → 申请开启本机执行」，阅读权限范围，再在 Mac 上单独确认。授权会设置此桌面专用的 SSH 登录公钥和通道。此后无需逐条批准。撤销授权可以阻止新连接，已经启动的本机任务可能继续运行。

| 维护操作 | 在 Mac 安装目录运行 |
| --- | --- |
| 已明确授权时手动配对 | `bash tools/hostrun.sh enable default` |
| 检查配对和实际命令执行 | `bash tools/hostrun.sh status default` |
| 撤销专用 SSH 授权，关闭通道 | `bash tools/hostrun.sh disable default` |

用其他实例名替换 `default` 可指定另一台桌面。容器终端可用 `hostrun -H 'uname -sm'` 验证执行环境。配对原理见[上游架构](architecture.md)。

**本机执行是单独的授权。** Claude 客户端的普通连接仍经桌面网关。获准在 Mac 执行的命令能使用 Mac 用户的文件和网络，包括另行发起请求。桌面断网保护无法限制这些命令。需要完整限制时请关闭此功能。

## 开发验证

```sh
node --test manager/test.mjs manager/*.test.mjs tests/student.test.mjs
bash tools/test-desktop.sh agentbox-claude:unified-1
bash tools/test-folders.sh agentbox-claude:unified-1
bash tools/test-isolation.sh default
```

最后一项需要已配置的锁定线路、本地镜像、Docker Compose、jq、uuidgen 和 curl。脚本在独立的临时项目中用空白卷模拟断线、停网关、崩溃和恢复，结束后清理测试项目。追加 `--hostrun` 可额外验证专用 SSH 通道，只检查握手，不会登录 Mac。
