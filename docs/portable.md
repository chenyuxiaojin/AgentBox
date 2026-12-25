# Windows 和旧学生版的安装与隔离

适用于 Windows 新安装和已有 `.agentbox/*.json` 的旧学生版。新装 Mac 请看 [Mac 说明](mac.md)。这里沿用 [GoldCage 的双容器结构](https://github.com/jidouqie/goldcage/blob/8afb9f0be5236e43caec82423930ef809fff234c/docs/architecture.md)，原作者 jidouqie。

让安装助手按 [AGENTS.md](../AGENTS.md) 准备依赖。Windows 首次运行 `windows\start.bat`。已有旧学生版时在原目录更新，保留原来的图标、`.agentbox` 和数据卷。不要混放两套配置。新建桌面默认使用 4 GB 内存，文件夹共享关闭。原来未设置内存的旧版继续使用 6 GB。

打开图标，在右上角点「设置」。这里可选文件夹、查看线路、调整内存、检查连接、备份和修复。只显示当前版本可用的功能。Windows 及旧学生版不提供新版 Mac 的 SSH 自动配对和多桌面管理台。

## 一套环境如何工作

```text
学生自己的电脑
├─ 本机 AI → mac/install.sh 或 windows/start.bat → agentbox.mjs
│  ├─ 首次使用 → 一次性配置页 → 验证代理 → Docker Compose
│  └─ 日常使用 → 读取当前环境 → 启动或复用 → 验收
├─ 浏览器 → 本机设置窗口 → 独立画面端口 → 桌面服务 3000
└─ Docker Desktop 的 Linux 虚拟机
   ├─ net      防火墙、sing-box、TUN → 指定的 SOCKS5 上游
   └─ desktop  共享 net 的网络空间，运行 XFCE、Selkies、Chrome、Claude
               /config → 此环境单独的持久数据卷
```

每套环境只常驻这两个容器。配置页只监听本机随机端口，检查会话和请求来源。安装成功或空闲过期后关闭，无需在线管理服务。Docker 检测和备份命令会短暂使用无网络的工具容器。

## 流量边界

- 下载项目和系统依赖、Docker 拉取镜像由本机和 Docker 引擎完成。构建中的软件包下载传入 HTTP 代理。安装前通过同一混合端口分别测试 HTTP CONNECT 和 SOCKS5。使用 gstatic 检测，必要时在相同代理上改用 Cloudflare 验证。
- 桌面通过 `network_mode: service:net` 加入网关。只有网关有 `NET_ADMIN` 和 TUN，桌面移除 `NET_ADMIN` 和 `NET_RAW`。两者不挂载 Docker Socket。主机只发布 IPv4 回环地址，不发布 VNC、SSH 或额外管理端口。要求 Docker 引擎 28 及以上，原因见 [Docker 的本机端口说明](https://docs.docker.com/engine/network/port-publishing/)。
- 网关先设置 IPv4 与 IPv6 出站默认丢弃，再启动代理。保留回环、已建立请求的响应、到指定上游的 TCP 和经过 TUN 的公网流量。桌面画面通过 3000 端口回应本机浏览器。响应路由不授予从该端口主动直连的权限。默认拒绝常见私网、链路本地、Docker 内置 DNS 与直连公网。
- `proxy/resolv.conf` 以只读方式挂载。普通 DNS 通过 TUN 交给 sing-box，使用同一代理访问 Cloudflare 的 DoH。使用 IPv4 查询。不支持的协议会失败。桌面里的应用不需要再配置宿主机的代理。
- 地区查询在桌面启动前经网关访问 `ipwho.is`，失败时尝试 `ipinfo.io`。只解析国家代码和时区，按系统支持的地区语言生成 locale，设置 XFCE、Chrome、应用启动参数。不能确认地区就暂停进入桌面。更换客户端出口后请用 config 重新启动。多语言地区、第三方翻译覆盖与账号偏好可能导致不同的界面语言。
- 上游客户端可能依据目标网站使用不同线路或直连，应给这套桌面指定无直连回退的独立出口。本机代理能接触连接信息。本机管理员、同一用户和能控制 Docker 的程序仍能访问容器与数据。隔离范围不包括恶意宿主机、物理链路、网站的账号识别或服务侧限制。

## 数据和更新

- `.agentbox/current` 只记录当前环境名。每套 `.agentbox/<名称>.json` 保存本机混合端口、随机环境 ID、桌面端口、显示配置与镜像标签等。无密码、订阅或账号登录步骤。目录默认不加入 Git。整个项目目录不要多机同步。
- 安装器以随机 ID 区分 Compose 项目、持久卷与网络，核对容器和卷的归属。启动失败时保留未完成标志，原地重试。普通开关机保留桌面数据。没有自动删除环境的操作。不要用系统级 Docker 清理命令。
- 默认 `/config/projects` 是项目目录。浏览器资料和 Claude 登录状态也在 `/config` 的独立卷中。备份和卷都包含敏感数据。切勿分享。备份在同一台电脑上，不能代替异地备份。
- `update` 更新应用。`repair` 以当前镜像配方重建这对容器，复用原卷。`rebuild --check` 仅核对本地配方变化。`rebuild` 先构建新镜像，再停机并把 `/config` 备份到 `.agentbox/backups`，检查归档可读后切换。失败会保留原配置并尝试启动原来在运行的镜像。手动安装到系统目录的程序和共享目录不在该备份内。
- 默认启动当前环境，`start --name work` 明确切换。`start --all`、`stop --all` 和 `verify --all` 可逐一操作已保存的环境。每个额外环境都需要独立内存和磁盘空间。

## 仅在本人明确需要时开启的选项

以下命令使用安装器。Mac 可把 `node agentbox.mjs` 换成 `bash mac/run.sh`。Windows 可用 `.\windows\config.bat` 传递 config 后面的参数。改配置会重建容器，请先保存工作。

| 目的 | 命令 |
| --- | --- |
| 普通屏幕 / 高分屏 | `node agentbox.mjs config --scale 1` 或 `--scale 2` |
| 共享唯一的课程练习目录 | `node agentbox.mjs config --code-dir "/完整路径/练习"` |
| 取消代码目录共享 | `node agentbox.mjs config --code-dir off` |
| 允许到本机 SSH 的连接 | `node agentbox.mjs config --hostrun on` |
| 再次阻止该连接 | `node agentbox.mjs config --hostrun off` |

`--code-dir`、`--skills-dir`、`--desktop-dir`、`--downloads-dir` 是**可读写**的授权，分别对应 `/workspace/code`、`/skills`、`/workspace/Desktop`、`/workspace/Downloads`。把参数设为 `off` 取消对应共享。不要共享家目录、密钥或整个磁盘。挂载代码目录后，Claude Code 从该目录启动。

Hostrun 沿用 GoldCage 的可选 Mac 工具。开启网络许可只对宿主机 SSH 端口生效，不会自动开启远程登录或设置 SSH 密钥。配置前先阅读容器内 `box-hostrun-setup --help` 和[上游说明](https://github.com/jidouqie/goldcage/tree/8afb9f0be5236e43caec82423930ef809fff234c)。完成配对后容器可以借用宿主机账号执行命令，会改变文件和网络隔离范围。关闭网络许可不会撤销已配对的 SSH 凭据。日常学习建议保持默认。

## 验证和排查

1. `node agentbox.mjs doctor` 检查本机 Docker 引擎、架构、内存和空间。Docker Desktop 首次启动报错时，在电脑上检查其界面。不要重置引擎或清理已有项目。
2. `node agentbox.mjs list` 显示本机环境。`node agentbox.mjs verify --name default` 检查网关、防火墙、回环端口、桌面会话、应用和代理联网。`box-check` 可在容器终端手动查看更详细的本机资料与公网出口，请勿对外转发。
3. 构建阶段失败先检查 Docker 的镜像下载网络、软件源和可用空间。端口检查失败请确认客户端已经打开，所选端口兼容两种协议。桌面启动失败则检查代理是否能访问地区查询站点、Claude 和 Google 软件源。先恢复网络，再从原目录重试。
4. 开发测试用 `node --test tests/student.test.mjs`。测试用临时目录验证配置、并发锁和页面授权，另用 Compose 校验双容器结构。不会创建真实桌面或接管你的工作环境。
