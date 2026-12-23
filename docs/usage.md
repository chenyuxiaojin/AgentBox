# 从启动到日常使用

## 第一次打开

1. 打开 Docker Desktop。若它没有运行，启动器会尝试打开它。Docker 可能按原有重启策略恢复其他项目，AgentBox 只管理自己的工作舱。
2. 双击桌面上的 **AgentBox**。如果需要查看启动过程，双击项目根目录里的 **启动 AgentBox.command**。启动器优先使用独立的 Chrome、Edge 或 Chromium 配置窗口，没有这些浏览器时使用默认浏览器。界面只监听本机，打开控制台不需要给 Docker 分配宿主机端口。
3. 点击左上角「应用程序」，搜索 Claude、Claude Code、Codex 或 Google Chrome，也可以按分类浏览。顶部任务栏用来切换窗口，右侧有两个工作区、输入法、时间和显示桌面按钮。
4. 服务要求登录时由你在舱内完成。各应用的 Linux 登录数据由本工作舱管理，不复用 Mac 浏览器资料。若登录链接在浏览器中打开，请保留在舱内浏览器完成回调。

## 桌面和控制中心

- 双击「项目」进入 `/work`。文件管理器左边的「项目」和「素材」通往两个共享目录。Claude Code 和 Codex 的快捷方式都会在 `/work` 打开终端。
- 在桌面空白处点右键可创建文件夹、调整图标或进入「桌面设置」更换壁纸。点面板空白处的右键菜单可调整面板。按 `Alt + F1` 可打开应用菜单，Mac 键盘对应 `Option + F1`，部分机型还需按住 Fn。
- 点桌面右边缘中间的小箭头，或按 `Ctrl + Option + 空格`，打开 Mac 控制中心。这里能切换全屏、打开访达、传送剪贴板、连接 SSH 和运行自检。按 Esc 收起。
- 从 0.1 升级时，旧的内置面板如需替换，会先保留为 `~/.config/xfce4/xfconf/xfce-perchannel-xml/xfce4-panel.xml.before-agentbox`。自动配置只创建缺少的快捷方式。同名文件会保留，之后可以自由移动或删除快捷方式。

## Claude in Chrome

升级到 0.3 后，工作舱默认使用 Google Chrome。它单独保存登录状态。旧版 Chromium 仍可从应用菜单打开，两个浏览器的账号和历史记录不会自动合并。升级会备份未修改的 Chromium 桌面快捷方式，保留自己编辑过的文件。

[Claude in Chrome](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome) 是 Anthropic 的可选扩展。启用后，Claude 能读取你已登录的页面并操作网页。请先确认你需要它。运行中的工作舱可在 **Mac 上的 AgentBox 目录** 分别执行以下命令。

| 目的 | 命令 |
| --- | --- |
| 安装并打开舱内 Chrome | `./target/release/abctl chrome install` |
| 检查舱内默认浏览器资料中的扩展版本和开关状态 | `./target/release/abctl chrome status` |
| 撤销舱内自动安装策略，Chrome 可能随之移除扩展及其本地数据 | `./target/release/abctl chrome off` |

安装使用 [Google 的 normal_installed 模式](https://support.google.com/chrome/a/answer/9867568?hl=en)。仅工作舱内的 Google Chrome 会显示由组织管理的提示，这项策略会影响舱内的各个 Chrome 个人资料。Mac 上的 Chrome 配置保持不变。策略只指定扩展的商店编号、下载地址和初始图标位置。启用选择保存在本机专用数据卷里，重建后会恢复。临时停用请直接打开舱内 `chrome://extensions` 关闭开关。

检查时，`managed` 表示已配置自动安装，`enabled` 表示发现已启用的商店版扩展，`disabled` 表示用户已停用，`pending` 表示还没有确认安装。遇到等待超时可重新打开舱内 Chrome 再查。安装命令不会代你登录或批准网页操作。

1. 点舱内 Google Chrome 工具栏上的 Claude 图标登录。看不到时，从拼图图标的扩展列表里打开。
2. 在 [Claude 的权限菜单](https://support.claude.com/en/articles/12902446-claude-in-chrome-permissions-guide) 选择需要的确认方式。处理已登录的网站前，建议使用逐步询问。
3. 若需要在 [Claude Code](https://code.claude.com/docs/en/chrome) 中操作浏览器，在舱内终端运行 `claude --chrome`，阅读首次连接提示。输入 `/chrome` 查看连接和管理网站权限。

## 文件和输入

- 拖文件到桌面或在「共享文件」选取文件，会复制到项目目录。单个文件最多 4 GiB，同名文件不会覆盖。文件夹和大素材直接用访达。项目通过挂载立即可见，通常不需要上传或下载。
- `/work` 对应项目读写目录，`/inbox` 对应素材只读目录。更改目录只会调整挂载位置，原文件保留在原处。目录不能重叠，不能是整个用户目录、用户系统库、常见凭据目录或符号链接。
- 点击输入框后可以用 Mac 输入法。确认中文候选词时，文字会经舱内剪贴板提交。也可将 Mac 切回英文后用 Ctrl + 空格切换舱内拼音。
- ⌘V 传入 Mac 文本或 PNG 截图。截图直接进舱内剪贴板，最大 12 MiB、4800 万像素，不写入项目文件夹。在图形应用中会发出粘贴按键，能否插入由目标程序决定。在终端中请接着使用当前工具自己的图片粘贴快捷键。
- ⌘C 取回所选文字。浏览器没有写入剪贴板权限时，在右侧控制中心点「剪贴板」手动传送。容器终端内对应的 Linux 键为 Ctrl + Shift + V 和 Ctrl + Shift + C。部分组合键受系统和浏览器保留。
- 桌面默认为 2 倍 Retina，设置中可切换到标准显示。大窗口或高像素密度会增加编码和内存消耗。

## 使用 Mac 工具

在工作舱终端执行以下命令。第二条只列出本机能找到的工具。第三条会在本机控制台弹出一次性确认。

```sh
cd /work
ab-mac tools
ab-mac run ffmpeg -version
```

例如将 `素材` 中的视频转为较小的预览，生成到 `项目`。请先替换为实际文件名。

```sh
ab-mac run ffmpeg -nostdin -n -i "/inbox/课堂片段.mp4" -vf scale=-2:720 -c:v libx264 -crf 23 -c:a aac "/work/课堂片段-预览.mp4"
```

单独作为参数传入的绝对路径会映射到本机。相对路径以当前项目子目录为准。包含在代码或某个选项内部的路径不会自动转换。弹窗显示最终程序、工作目录、参数，拒绝或等待 90 秒均不执行。每次任务最多运行 30 分钟，输出分别限制为 64 KiB。Mac 中未安装的工具不会出现。

程序以 Mac 用户权限运行。即使共享目录只读，**获批的本机程序**也可能直接修改本机原件。尤其需要核对脚本、项目依赖和解释器参数。不要直接批准未知的 Node、Python、npm、Git 或构建脚本。可在设置里暂停接收任务。无需给 Mac 打开远程登录。

## SSH 与 SFTP

点击桌面右侧小箭头，可直接打开 Mac 的 SSH 终端。命令行也可以独立使用。实例用专用密钥和严格主机验证，通过本机 Docker 连接。不会向 LAN 暴露 SSH，正常使用无需编辑 `~/.ssh/config`。

```bash
box=./target/release/abctl
"$box" shell
"$box" ssh 'cd /work && pwd'
"$box" sftp
config=$("$box" ssh-config)
ssh -F "$config" agentbox 'id -un'
sftp -F "$config" agentbox
```

若要使用支持独立 SSH 配置的客户端，指向 `abctl ssh-config` 输出的文件，选择别名 `agentbox`。此入口依赖本机 Docker 命令，不能复制给另一台电脑登录。没有向工作舱转发 Mac SSH Agent。访问外部 Git 时优先使用支持现有 HTTP 代理的 HTTPS 地址。额外的远端 SSH 访问需要相应代理和独立凭据。

## 连接和排障

在「连接与自检」点击「对比线路」，或运行 `./target/release/abctl diagnose`。它会通过指定的 Mac 代理端口和舱内 SSH 通道分别访问四个固定 HTTPS 地址，比较状态码与耗时。不会测试其他端口，不带登录凭据，也不请求模型。

- Mac 有响应、工作舱无响应，可以先重连 SSH 再测一次。
- 两边同时超时，先看本机代理是否在线，再排查上游或目标网站。单次测试无法断定哪台服务器发生故障。
- 两边均有 HTTP 响应，说明这次请求到达了网站。匿名 HEAD 请求也可能被拒绝。登录失败、对话中途超时、长连接中断需另行核实。

| 现象 | 先检查 |
| --- | --- |
| 控制台打不开 | 双击启动器重新取得本机入口。不要收藏带令牌的网址。默认端口冲突时会选择临时端口 |
| 桌面断开，其他界面正常 | 先在控制中心点「重新连接画面」。仍故障时去「连接与自检」重连 SSH。容器不需要因此重建 |
| SSH 正常但网络失败 | 核对本机 HTTP 或混合代理端口。配置页会先测 Mac 再测容器。代理失效时不会自动改用另一端口 |
| 代理已连接，只有某一服务失败 | 查看对应服务状态、账户权限与登录提示。测试站返回的机房代号只描述本次请求，不代表服务商或账户地区 |
| SSH 主机身份不一致 | 立即停止，核对 identity 卷和本机 known_hosts，确认实例归属后恢复配套数据。不要自动接受其他密钥 |
| 一直黑屏或卡顿 | 检查 Docker Desktop 可用内存、舱内内存与 OOM 记录。可降到 1 倍显示，或提高舱内资源上限后重建 |
| 传文件失败 | 检查共享目录是否仍存在、是否跨磁盘、是否有重名文件。可以直接在访达打开本机目录 |
| 镜像下载中断 | 先测选定的代理。再次运行安装，保留校验成功的包。不要清理其他项目的镜像和构建缓存 |

```bash
./target/release/abctl check
./target/release/abctl ssh inspect
docker --context desktop-linux logs --tail 40 agentbox-v1-studio
```

控制台日志位于 `~/Library/Application Support/AgentBox/logs`。排障时只摘录必要错误并去掉个人信息。

## 停止、更新与回退

关闭浏览器窗口仅断开显示。控制台保持运行，桌面程序可以继续工作。点击「停止工作舱」会结束舱内窗口。退出控制台会断开代理与任务通道。重开时双击启动器即可。

```bash
./target/release/abctl stop
./target/release/abctl close
./target/release/abctl start
```

拿到已审阅的新版代码后，可重新运行安装脚本准备依赖，再用下面的命令构建和应用新版。构建阶段不影响当前工作舱。**切换前先保存所有窗口并结束本机任务**。重新建立容器时，系统目录内手动安装的软件不保留。镜像回退不会撤销数据文件或应用内部数据库迁移。

```bash
./target/release/abctl build --candidate
./target/release/abctl upgrade --apply
./target/release/abctl open
```

验证失败会尝试重新启用上一个本地镜像。需要手动回退时运行 `./target/release/abctl rollback --apply`。只保留最近一次切换前的镜像标签。

## 安全移除

在保存工作后运行 `./target/release/abctl remove --apply` 可移除本工作舱容器和后台控制台，保留镜像、密钥、两个数据卷、项目与素材。再次运行启动器可以恢复。要完全删除账号和身份数据，先单独备份并核对下列位置，再通过 Docker Desktop 和访达有选择地移除。仓库没有一键清空用户数据的操作。桌面上的 `AgentBox.app` 仅用于在本机启动这个项目，可单独移到废纸篓。移动项目后，移除旧桌面图标并在新位置重新安装。

| 资产 | 本机位置 |
| --- | --- |
| 用户数据、登录资料 | Docker 命名卷 `agentbox_home_v1` |
| SSH 主机身份和 Linux 钥匙环密钥 | Docker 命名卷 `agentbox_identity_v1` |
| SSH 客户端身份、配置、浏览器和本机控制台状态 | `~/Library/Application Support/AgentBox` |
| 用户文件 | 设置中实际选定的项目和素材文件夹 |
| 运行和回退镜像 | `agentbox-local:dev`、`agentbox-local:candidate`、`agentbox-local:previous` |

备份应将两卷与本机私钥配套保护，并单独备份项目文件。它们可能包含账号登录信息，严禁作为安装包或加入版本库。
