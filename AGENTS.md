# 给学生的本机 AI · 安装 AgentBox

这是 `https://github.com/chenyuxiaojin/AgentBox/tree/student` 对应的安装说明。学生把这个链接交给你安装时，目标是**让这台电脑上的本人进入一套可联网的独立图形桌面**。遵守用户的实际意愿、系统权限与适用规则。只要求解释、审查或对齐时不要执行。没有本机终端权限时请说明限制，并给出 README 的双击入口。

## 1. 确定目录

- 只能在学生正在使用的个人电脑上安装。先确认系统、已有工程和可用空间。不要在云端沙箱、远程 Docker 或老师的服务器上运行。
- 当前目录已经是这个学生版，或 `~/AgentBox-Student` 下已有 `agentbox.mjs`、`installer` 和 `compose.yaml`，就沿用它。核对 Git 来源及分支。不要覆盖其他同名项目、切换别人的工作分支、重复克隆或删除 `.agentbox`。仅在首次安装且目标不存在时，从公开仓库取 `student` 分支。

Mac 的首次下载命令

```sh
git clone --depth 1 --single-branch --branch student https://github.com/chenyuxiaojin/AgentBox.git "$HOME/AgentBox-Student"
cd "$HOME/AgentBox-Student"
```

Windows PowerShell 的首次下载命令

```powershell
git clone --depth 1 --single-branch --branch student https://github.com/chenyuxiaojin/AgentBox.git "$HOME\AgentBox-Student"
Set-Location -LiteralPath "$HOME\AgentBox-Student"
```

没有 Git 时从 [同一分支 ZIP](https://github.com/chenyuxiaojin/AgentBox/archive/refs/heads/student.zip) 解压到独立的临时目录，把其中的 `AgentBox-student` 文件夹移到上述空闲位置。Mac 可用 `ditto -x -k`，Windows 可用 `Expand-Archive`。检查下载内容后再运行。不要从默认分支、通用 Release 或原作者仓库安装。

## 2. 一次启动

在工程根目录执行，允许长时间运行，保留安装终端并跟进退出状态。

| 平台 | 第一次和以后都用 | 重新验收 |
| --- | --- | --- |
| macOS | `bash mac/start.command` | `bash mac/check.command` |
| Windows PowerShell | `.\windows\start.bat` | `.\windows\check.bat` |

启动器会准备本地 Node.js、检查 Docker Desktop 及其 Linux 引擎。缺少组件时会下载，安装 Docker、系统授权、许可协议和重启由学生在本机确认。重启后回到同一个目录继续。不要代为同意协议、修改系统代理或关闭安全机制。

- 第一次会打开一个仅限本机的一次性配置页。告诉学生「请看刚打开的窗口，在里面选自己的代理状态并填写混合端口。有订阅但不会配，或还没有代理，都可以在窗口里查看建议」。等待学生在页面里操作，保持启动进程运行。
- 代理客户端推荐 [Clash Verge Rev](https://github.com/clash-verge-rev/clash-verge-rev/releases)。缺少服务时优先推荐学校或机构提供的授权代理。学生在客户端内配置自己的订阅和稳定的全量代理出口。不要索取订阅链接、节点、密码、验证码、Token、Cookie 或账号资料，不要扫描端口或导入旧用户配置。
- 若学生已明确给出可用的混合端口，可以跳过向导。把示例中的 `7890` 换成该端口，Mac 运行 `bash mac/run.sh install --proxy 7890`，Windows 运行 `.\windows\start.bat --proxy 7890`。旧环境换端口用 `config` 双击入口，先提醒保存工作。
- 只能打开终端时可以给启动命令追加 `--no-open`。首次运行请学生在**本人电脑的终端**打开显示的一次性安装地址，勿将包含会话串的网址转发出去。已装好且仅需检查时使用表中验收命令。

## 3. 以实际结果为准

安装器检查混合端口、构建镜像、启动网关和桌面、确认地区、核对图形会话和应用，并验证桌面能实际联网。首次下载耗时随网络变化。成功后自动打开桌面，常规启动还会尝试创建 AgentBox Student 快捷方式。

- 必须看到进程正常结束、`验收通过` 和实际的 `http://127.0.0.1:端口/`。只看到镜像下载完成、进程 running 或 HTTP 200 都不够。用表中命令复核，并把可点击的本机桌面链接和语言、时区告诉学生。提醒学生在桌面里打开 Chrome、登录 Claude。扩展若只配好自动安装，请如实说明。
- 交付时说明首次打开 Claude Desktop 可能提示「Choose password for new keyring」。请学生本人在新桌面内设置并记住独立的钥匙环密码。不要使用电脑密码，不要让学生把它发给 AI，不要代填或关闭凭据保护。
- 端口失败时让学生在同一个窗口修正。首次安装失败也重用原目录。遇到 Docker Desktop 未运行、网络不可用、磁盘不足，请针对具体报错处理。不要中断其他 Docker 项目，不要运行全局清理。
- 仅在学生主动要求新的账号环境时使用 `new-instance`。修复、升级、重建、共享目录和 Hostrun 均非默认安装步骤。勿自动执行。不要展示机器标识、代理地址、原始配置、日志中的隐私或账号数据。
