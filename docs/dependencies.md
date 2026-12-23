# 第三方组件和版本

AgentBox 是独立的本机 Docker 工作桌面项目。各产品名称用于说明兼容对象。软件、服务和商标归相应权利人。首次构建从各自的软件源取得应用，登录、授权及服务条件遵循各自提供方。

| 组件 | 取得方式与版本管理 |
| --- | --- |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) 和 Docker Compose | 由用户在 Mac 上安装。只使用本机 desktop-linux 上下文 |
| [Debian](https://www.debian.org/) | [Dockerfile](../Dockerfile) 固定 trixie-slim 基础镜像摘要。APT 校验软件源签名，安装器按索引中的 SHA-256 校验下载 |
| OpenSSH、TigerVNC、Xfce、Fcitx 5、GNOME Keyring、Chromium、字体和主题 | 从 Debian 仓库安装，清单见 [packages.sh](../guest/packages.sh) 与 [xfce-packages.sh](../guest/xfce-packages.sh)。版权说明在镜像的 `/usr/share/doc/<包名>/copyright` |
| [Google Chrome](https://www.google.com/linuxrepositories/) | [安装模块](../guest/chrome/install.sh) 只导入指定的 Google 主密钥，核对已签名的 ARM64 稳定版索引及安装包 SHA-256。下载或验证失败时停止。 |
| [Claude in Chrome](https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn) | 用户选择安装后，由舱内的 Chrome 向官方商店下载并更新。[策略](../guest/chrome/claude.json) 和[开关](../guest/chrome/extension) 可单独检查。 |
| [Claude Desktop](https://claude.ai/download) | Linux ARM64 稳定软件源。校验签名公钥指纹与 APT 元数据。公钥变化时暂停安装并核验 |
| [Node.js](https://nodejs.org/dist/v22.24.0/) | Linux ARM64 22.24.0。压缩包的 SHA-256 固定在 [apps.sh](../guest/apps.sh) 中 |
| [Claude Code](https://www.npmjs.com/package/@anthropic-ai/claude-code)、[Codex CLI](https://www.npmjs.com/package/@openai/codex) | 镜像构建时分别安装 2.1.357、0.180.0。安装脚本不使用个人登录凭据 |
| [noVNC](https://github.com/novnc/noVNC/tree/v1.7.0) | `@novnc/novnc` 1.7.0。npm 锁文件固定完整性摘要，按 MPL-2.0 等原有条款分发。便携包提供完整的未修改 npm 包、来源文件和许可。显示适配在 [ui/display.js](../ui/display.js) 中独立实现 |
| [Moby seccomp 配置](../security/NOTICE.md) | 随源码提供基于 Moby 配置修改的浏览器规则及其 [Apache 2.0 许可](../security/MOBY-LICENSE) |
| Rust 依赖 | [Cargo.lock](../Cargo.lock) 固定版本和校验值。便携包的 `licenses/rust/INDEX.txt` 和对应子目录提供构建平台的依赖清单及许可文件 |

默认壁纸 Night Shift 为本项目生成的插画，随两个 ZIP 发布包分发。直接克隆仓库时，构建脚本从指定版本的源码包读取壁纸并[校验 SHA-256](../guest/desktop/background.sh)。无法获取或校验时，镜像可改用 Xfce 随附的背景。桌面图标由 Xfce 图标主题及对应应用提供。

## 版本和发布物

- 仓库提供源码和构建脚本。发布页另提供 Apple 芯片 Mac 便携包，包含本机 Rust 程序、显示组件和许可文件。两者都不包含 Docker 镜像、Linux 应用二进制、代理订阅、已登录账号或用户数据。
- Debian 和 Claude Desktop 跟随软件源的签名索引。不同时间重建镜像时版本可能变化。运行 `./target/release/abctl check` 查看实际安装版本。
- 在干净的 Git 检出中完成依赖安装后，可用 `bash scripts/package.sh` 生成两个 ZIP 和 SHA256SUMS。使用联网下载的制品前核对仓库归属、版本和外部校验值。文件摘要用于核验内容是否一致，不能替代发布方签名。此版没有 Apple 开发者公证。
- macOS 首次启动受本机安全设置限制时，可以阅读源码后在本机编译。不应关闭系统安全检查、删除安全属性或导入陌生的证书。
