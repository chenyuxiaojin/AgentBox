# AgentBox Claude 部署说明

本分支用于 macOS 上的 Claude 隔离桌面。先阅读 README.md、LICENSE。保留 GoldCage 原作者 jidouqie 的署名、许可和 Required Notice。仅限许可允许的非商业用途。

## 接到安装请求时

目标是让用户双击 Mac 桌面上的 **AgentBox Claude** 直接使用原桌面。你负责完成安装、启动和验证。不要让用户手动配置 Docker、运行命令、在管理台新建实例或记住网址。

1. 确认 macOS、可用空间和安装目录。优先复用原来的 Claude 专属版。可将 `~/Desktop/AgentBox Claude.app/Contents/Resources/AgentBoxProject` 当作纯文本路径读取，核实目录下有 `manager/app.mjs`、`mac/install.sh`。也可核查本机 Docker 项目 agentbox-claude 的工作目录。已有安装先保留配置、登录卷及本地改动，不要覆盖旧目录、重置分支或删除容器。若只有 v0.3 或更早的 Rust 版，保留旧版，另装 main。
2. 首次安装请把 [main](https://github.com/chenyuxiaojin/AgentBox) 放入固定目录，例如 `"$HOME/Library/Application Support/AgentBox Claude"`。可用 git clone --branch main 或下载 main 源码包解压。不要从临时目录或下载目录直接生成长期使用的图标。已有 Claude 专属版若缺少安装脚本，先检查原目录、分支、远端和本地改动。仅当用户要求更新且确认是本仓库干净的 main 分支时，用 `git pull --ff-only origin main` 更新。无法安全快进时保留原状。进入安装目录，无需 npm install。
3. 检查 Node.js 20 以上、Docker Desktop 和 Compose。已有 Homebrew 时，下一步的安装脚本可补齐缺少的依赖。没有 Homebrew 且缺少依赖时，在用户授权范围内通过 [Node.js LTS](https://nodejs.org/en/download) 和 [Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/) 对应芯片的官方安装包完成安装。需要系统密码、许可或桌面访问授权时，请用户在本机确认。只使用本机 Docker Unix 套接字，不切换用户的 Docker 上下文，不改系统或代理软件设置。
4. 已有默认桌面或已在管理台保存唯一一条线路时，运行 `bash mac/install.sh`。首次安装需要用户指定的 HTTP 和 SOCKS5 混合端口，或局域网 IPv4:端口。未知时只问这一项，不猜端口、不扫描、不索取订阅和口令。运行 `bash mac/install.sh --proxy 端口号`，用用户指定的值替换占位符。默认只安装一个桌面。不要自动开启 Mac 远程登录、hostrun 或文件夹共享。
5. 等待脚本完成，它会按需启动 Docker、检查线路、启动桌面、核验应用与本机端口、生成图标并直接打开桌面。首次下载较慢，不要重复启动。运行 `node manager/app.mjs status` 核对 default 就绪和实际端口，检查 `test -x "$HOME/Desktop/AgentBox Claude.app/Contents/MacOS/AgentBox"` 和 `curl -qfsS --noproxy '*' -o /dev/null http://127.0.0.1:实际端口/`。交付时只需指出图标、验证结果，并让用户自己登录 Claude。不要额外打开管理台或重复开窗。

失败时保留配置和原始数据，按错误检查依赖、镜像下载、混合端口或权限。不要输出私有配置、令牌、完整环境变量和登录资料。脚本完成配置后可在原目录运行 `bash mac/install.sh` 继续安装。网页可达不代表应用安装或账号登录成功。仅在用户要求管理线路、共享目录或多开时，运行 `node manager/app.mjs open` 打开本机管理台。

## 开发验证

运行 `node --test manager/test.mjs manager/regression.test.mjs manager/desktop.test.mjs` 和 `node manager/app.mjs status`。多实例停启测试只用新建的空白实例，不操作已有登录桌面。
