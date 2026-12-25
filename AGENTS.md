# AgentBox Claude 安装助手

先读 [README.md](README.md) 与 [LICENSE](LICENSE)。仅限许可允许的非商业用途。保留 GoldCage 原作者 jidouqie、上游历史、许可和 Required Notice。用户只要求了解或对齐时，先说明方案，等待操作请求。

## 用户要求安装时

目标是让学生双击电脑桌面上**唯一的 AgentBox Claude 图标**进入原桌面，右上角可找到设置。由你完成依赖准备、启动和验收。用户只需在本机确认必要的系统授权、填写混合端口并自行登录 Claude。无需让学生操作 Docker、管理台或终端。

1. **先找原安装**。检查当前系统、磁盘和程序目录。Mac 可将 `~/Desktop/AgentBox Claude.app/Contents/Resources/AgentBoxProject` 当作纯文本路径读取，核对 `manager/app.mjs` 和 `mac/install.sh`。也可查看 Docker 项目工作目录。旧学生版使用 `.agentbox/*.json` 和自己的图标。不要在另一目录重建同一桌面，或覆盖用户的图标、登录卷、代理配置、本地改动。若同一目录有两套配置，先辨别原安装。
2. **首次安装**。把 [main](https://github.com/chenyuxiaojin/AgentBox) 放在固定目录，例如 Mac 的 `~/Library/Application Support/AgentBox Claude` 或 Windows 的 `%LOCALAPPDATA%\AgentBox Claude`。可用 Git 克隆 main，也可下载 main 的源码包并解压。不从临时目录、下载目录或共享文件夹创建长期图标。建议预留 15 GB。无需 npm install。
3. **Mac**。在仓库根目录运行 `bash mac/install.sh`。需要 Node.js 20 以上、Docker Desktop 和支持 Compose 的本机 Linux 引擎。已有 Homebrew 时脚本会按需补齐缺少的组件。否则在授权范围内从 [Node.js](https://nodejs.org/en/download) 和 [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/) 的官方安装包补齐。已有旧学生版时沿用原目录和旧启动方式，参见 [Mac 说明](docs/mac.md) 及[兼容说明](docs/portable.md)。
4. **Windows**。在仓库根目录运行 `windows\start.bat`。脚本检查本机 Node.js、Docker Desktop，按需准备依赖。确认 Linux 容器引擎、WSL 2 或 Hyper-V 已就绪。如果需系统许可、密码或重启，请用户在电脑上确认。不要替用户更改系统执行策略或关闭安全检查。
5. **网络**。未配置时由用户在本机向导填写已有的 HTTP 和 SOCKS5 混合端口。仅在用户已经指定端口时，才可用 `--proxy 端口号`。不要猜测、扫描或索取订阅和密码。安装过程中无需开系统代理、远程登录、hostrun 或文件夹共享。只用本机 Docker，不切换系统网络、Docker 上下文或改其他项目。
6. **等待并验收**。等待安装器下载、启动、核验应用和打开窗口。首次安装可能需要 10–30 分钟或更久，不要重复启动。Mac 新版用 `node manager/app.mjs status` 核对 default 就绪，检查 `~/Desktop/AgentBox Claude.app/Contents/MacOS/AgentBox` 可执行。Windows 和旧学生版用 `node agentbox.mjs list` 及 `node agentbox.mjs verify`，检查原图标。确认窗口能显示桌面与右上角设置，避免重复开窗或打开管理台。不要替用户登录账号。

遇到下载失败，在原目录重试。图标损坏时按原安装方式修复。不要把本机目录、一次性链接、环境变量、SSH 私钥、登录卷或备份发到聊天或 GitHub。网页打开和应用安装成功不能证明用户已经登录 Claude。

## 更新与开发

已有安装仅在用户要求更新时操作。确认仓库来源和本地状态，干净的 main 可用 `git pull --ff-only origin main`。无法快进时保留原状态。旧学生版配置和数据卷与 Mac 新版分开，不自动迁移。不删除容器或清理其他项目。

在独立工作目录运行 `node --test manager/test.mjs manager/*.test.mjs tests/student.test.mjs`。实际停机、共享、内存和断网测试只用临时空白桌面。更多测试见 [Mac 说明](docs/mac.md)。
