<p align="center"><img src="ui/mark.svg" width="68" alt="AgentBox"></p>

# AgentBox

在 Apple 芯片 Mac 上，用 Docker Desktop 运行完整的中文 Xfce 桌面。它有自己的应用菜单、用户目录、SSH 密钥和网络出口。Mac 上的文件可以直接在工作舱里使用。要借用 Mac 做转码或渲染时，先查看具体命令，再决定是否运行。

[下载 Apple 芯片版](https://github.com/chenyuxiaojin/AgentBox/releases/latest) · [安装前检查](AGENTS.md) · [使用与排障](docs/usage.md)

## 交给 Agent 安装

复制下面的提示词。首次安装时，另行告诉 Agent 你在这台 Mac 上选择的代理端口。端口保存在仓库外的本机设置中，无需提供节点地址、订阅链接或密码。

> 请在我的 Apple 芯片 Mac 上用 Docker Desktop 独立安装 https://github.com/chenyuxiaojin/AgentBox 。先阅读仓库根目录的 AGENTS.md，执行预检。只使用我确认的本机 HTTP 或混合代理端口。安装后跑完自检，确认项目双向读写、素材只读、SSH 和容器内代理都可用，给出桌面入口和实际结果。保留其他容器、日常代理、SSH 和登录配置。不要代登录或导入个人凭据。

## 自己安装

1. 准备 Docker Desktop 和一个可用的本地 HTTP 或混合代理。首次构建需要下载 Linux 桌面、浏览器与应用。建议预留至少 10 GiB 磁盘空间。
2. 从[发布页](https://github.com/chenyuxiaojin/AgentBox/releases/latest)下载 `AgentBox-Mac-arm64-版本号.zip` 和 `SHA256SUMS`，核对 SHA-256。解压后把文件夹放到一个会长期保留的目录，双击 **安装 AgentBox.command**。使用源码时还需要 Rust 1.85 以上、Cargo、Node.js 与 npm。
3. 输入本机代理的端口号。安装程序会测试线路、准备工作目录、生成专用密钥、构建镜像并执行自检。首次下载中断可再次运行。
4. 安装完成后双击桌面上的 **AgentBox**。也可从项目内的 **启动 AgentBox.command** 查看启动过程。点左上角 **应用程序** 搜索应用。双击 **项目** 打开 Mac 共享目录，右键单击桌面空白处可以更换壁纸。点右边缘的小箭头或按 `Ctrl + Option + 空格`，就能打开 Mac 控制中心。

如 macOS 提示无法验证下载的程序，优先审阅源码后从源代码构建。安装脚本不会修改系统安全设置，也不会启用系统远程登录。

### 从源码安装

```bash
git clone https://github.com/chenyuxiaojin/AgentBox.git
cd AgentBox
bash scripts/preflight.sh
bash scripts/install.sh --desktop
./target/release/abctl check
```

已有旧版工作舱时，重新安装会保留现有容器。要启用新版桌面，请按[升级步骤](docs/usage.md#停止更新与回退)切换镜像。

安装脚本会询问本机 HTTP 或混合代理端口，只填写数字。非交互运行时加 `--proxy` 和对应数字。已有配置时省略 `--proxy`。加 `--no-open` 可保持控制台在后台运行。

## 三个常用操作

| 目标 | 做法 |
| --- | --- |
| 在两端使用同一个项目 | Mac 的 `~/AgentBox/项目` 映射到 `/work`，可在两边编辑。拖文件进工作舱会复制一份到这里，同名不覆盖 |
| 读取原始素材 | Mac 的 `~/AgentBox/素材` 映射到 `/inbox`，Docker 挂载只读。大文件可通过访达移动 |
| 使用 Mac 工具 | 在舱内终端进入 `/work`，先运行 `ab-mac tools`。试用 `ab-mac run ffmpeg -version`，在本机窗口查看并确认 |

**重要**　项目目录是同一份文件。在工作舱里删除项目文件也会删除 Mac 上的对应文件。Mac 任务使用本机用户权限，获批的程序可能读取其他文件或使用本机网络。只确认你认识的完整命令。

## 在 Chrome 里使用 Claude

舱内默认浏览器是 Google Chrome。需要 Claude 读取和操作网页时，可在用户同意后从 Mac 上的仓库目录执行 `./target/release/abctl chrome install`，从 Chrome 官方商店安装 [Claude in Chrome](https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn)。默认不安装扩展。用户自行登录、选择权限和连接 Claude Code。[了解安装范围和停用方式](docs/usage.md#claude-in-chrome)

## 遇到超时

从桌面右边缘的小箭头进入「连接与自检」，先点「环境自检」，再点「对比线路」。你可以看到同一批网站从 Mac 指定代理和工作舱发起的请求各用了多少时间。收到 HTTP 403 或 404 说明网站已响应这次匿名探测，账号登录情况还需要在对应应用里确认。

## 范围

- 包含 Claude Desktop、Claude Code、Codex CLI、Google Chrome、终端和文件管理器。保留 Chromium 供旧工作舱使用。各应用使用自己的官方登录流程。可用性、订阅、身份验证由相应服务决定。
- 单个 Compose 项目。保留两个独立命名卷，桌面数据和 SSH 主机身份能跨容器重建保存。多人共享仓库时，每台机器独立生成密钥。
- 运行期只开放经过验证的本机控制台。桌面与 SSH 通过 Docker 和 SSH 隧道访问。需要联网的程序应支持 HTTP 代理。没有通用的 UDP、透明网络转发和音频串流。
- 目前在 Apple Silicon 与 Docker Desktop 上测试。暂未支持 Windows、Intel Mac、同时多开多个工作舱，以及替代 Docker Desktop 的其他引擎。
- 源码与便携包均不包含已登录的账号、私钥、业务文件、个人代理节点或预装了账号的 Docker 镜像。独立安装时由本机从各软件来源取得依赖。

[使用与维护](docs/usage.md) · [设计和权限](docs/architecture.md) · [安装指引](AGENTS.md) · [第三方组件](docs/dependencies.md) · [本机验证](docs/testing.md)
