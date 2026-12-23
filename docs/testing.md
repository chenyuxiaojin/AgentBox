# 本机验证

## 无需启动容器

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
```

测试覆盖参数和路径校验、目录映射、剪贴板 PNG 边界以及代理错误和网站响应的分类。用 `bash scripts/compile.sh` 生成发布程序。发布前核对 `git status` 和 `git diff --cached`。

## 验证候选镜像

先在装有 Docker Desktop 的 Apple 芯片 Mac 上完成安装，再构建候选镜像。

```sh
./target/release/abctl build --candidate
bash tests/fresh-image.sh
```

测试创建隔离的临时容器和专用密钥，只把这次的公钥挂入容器，不装载日常用户卷或共享目录。在禁用外网的条件下检查桌面、浏览器、命令行和沙箱。测试退出时只停止本次创建的临时容器。

## 端到端验证

以下命令按用途分别执行。仅适用于空白、未登录、没有用户工作的测试舱。控制器测试依赖 Mac 的 FFmpeg 和 FFprobe。带浏览器的测试要求 Node 可以导入 `playwright-core`，且本机已安装 Playwright 对应的 Chromium。生产安装不需要 Playwright。

| 命令 | 验证内容 |
| --- | --- |
| `node tests/ssh.cjs` | SSH 专属配置、SFTP 中文文件名、双向传输与只读素材 |
| `node tests/acceptance.cjs` | 拒绝未认证和跨来源调用、同名保护、路径边界、代理重连、只批准固定 FFmpeg 测试命令 |
| `node tests/port.cjs` | 暂停控制台和代理，检查不回退直连。临时占用默认端口并检查备用端口 |
| `node tests/lifecycle.cjs --idle-desktop` | 拒绝不合法挂载，切换核心数和显示倍率、重启、恢复原值，并检查主机身份和用户卷 |
| `node tests/input.cjs` | 空白文档、中文合成输入、复制、粘贴、快捷键与保存 |
| `node tests/image.cjs` | 生成测试图片，比较跨端 PNG 摘要，并检查舱内 Chromium 的粘贴事件 |
| `node tests/ui.cjs xfce` | 核对桌面占满窗口，打开应用菜单、右键菜单与 Mac 控制中心，验证剪贴板和菜单快捷键 |
| `node tests/ui.cjs panel diagnosis health desktop app=terminal app=code app=codex app=browser app=desktop app=files` | 浏览器检查控制台、移动宽度、诊断、自检和六个应用的实际窗口 |
| `node tests/interactive.cjs` | 模拟拖放、临时视频、舱内发起的 Mac 媒体信息查询和用户批准或拒绝 |

控制台测试会更改本工作舱的运行状态、开关和窗口。严格按上述边界使用，测试生成的截图和日志仅存本机，勿提交。浏览器能打开欢迎页不代表用户已登录、完成验证或能使用模型。
