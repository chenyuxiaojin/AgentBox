# AgentBox 安装和维护约定

若用户要安装这个仓库，按下面顺序完成本机部署。命令从仓库根目录执行。先确认这是用户选择的源码或便携包，保留现有工作。不要把本机配置写回 Git。

源码入口为 https://github.com/chenyuxiaojin/AgentBox 。无需 Rust 或 Node.js 的便携包在同一仓库的 Releases。使用便携包时，在新的私有临时目录下载同一版本的 `AgentBox-Mac-arm64-版本号.zip` 与 `SHA256SUMS`，用 `shasum -a 256 文件名` 逐字核对摘要，再用 `ditto -x -k` 解压到空目录。只使用版本发布者的原件。不要在下载目录或临时目录直接安装。用户偏好源码或需要查看实现时，优先克隆仓库。请先检查目标文件夹，避免覆盖已有项目。

1. 阅读 README.md、compose.yaml、Dockerfile 和 scripts/install.sh。在已有检出目录里先看 git status，保留用户改动。项目必须在 Mac 本地的独立目录中。
2. 运行 `bash scripts/preflight.sh`。要求 Apple 芯片 Mac、Docker Desktop 和本机 desktop-linux Unix 套接字。源码还需要 Rust 1.85 以上、Cargo、Node.js、npm。便携包具有 BUNDLE.SHA256，先核对整个压缩包来源及外部校验值。不改全局包管理器、开机启动或系统安全策略。
3. 如果已有该工作舱配置，复用已有端口，省略安装命令中的 `--proxy`。新装时优先使用用户已经指定的本机 HTTP 或混合端口。若没有端口，可在用户允许范围内查看本机正在监听的代理客户端及端口。多条线路时只问用户选用哪一个。无须订阅链接、账号、密码或 SSH 私钥。
4. 运行 `bash scripts/preflight.sh --proxy 端口号` 核验候选端口。仅对已选端口操作。请勿改动系统代理、代理客户端的默认出口、远程服务器或其他容器。Docker Desktop 关闭时，启动它可能恢复其他配置为自动重启的容器。
5. 运行 `bash scripts/install.sh --proxy 端口号 --desktop --no-open` 并等待完成。已有工作舱时仅运行 `bash scripts/install.sh --desktop --no-open`。安装在同一用户下重复执行会保留数据。构建失败先定位首个具体错误，网络暂时中断可重跑，复用已校验的软件包。
6. 检查 `./target/release/abctl check` 的全部结果，并在用户希望打开时运行 `./target/release/abctl open`。交付桌面图标、项目内备用入口、共享目录、资源上限、代理是否通过测试及未验证事项。应用登录和单次 Mac 任务由用户亲自决定。不得替用户批准未经明确授权的命令。
7. 浏览器默认使用舱内 Google Chrome。Claude in Chrome 会接触网页。仅在用户明确选择安装时，在工作舱已启动后执行 `./target/release/abctl chrome install` 和 `./target/release/abctl chrome status`，核对商店版扩展状态。禁止把此配置写到 Mac 的浏览器或其他 Docker 项目。登录与网站权限交给用户。
8. 升级、回退或移除前先保存工作并确认用户意图。只操作带本项目所有权标记的资源。不得执行 Docker 全局清理，不动其他容器、网络、卷或用户的 SSH 文件。操作入口见 docs/usage.md。

## 开发

- Rust 负责配置、生命周期管理、SSH、浏览器控制台与 Mac 任务。容器初始化在 guest/，显示逻辑在 ui/。仅对必要的目录做挂载。主机数据目录在 Git 外。
- 修改后运行 `cargo fmt --check`、`cargo clippy --locked --all-targets -- -D warnings` 和 `cargo test --locked`。发布程序用 `bash scripts/compile.sh` 生成，避免路径信息进入二进制文件。
- 端到端测试使用新建的空闲工作舱。测试可能关闭窗口、切换资源、写入临时文件或短暂断开代理。不要在有用户任务或已登录数据的桌面上抓屏、运行整套验收或做恢复演练。
- 禁止输出控制台令牌、密钥、认证配置和浏览器资料。不得将运行目录、项目数据、完整日志或桌面截图加入源码包。
