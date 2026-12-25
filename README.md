# AgentBox Claude

双击电脑桌面上的 **AgentBox Claude** 进入独立的 Claude 桌面。右上角的 **设置** 可以管理文件共享、网络、内存和备份。日常使用只需要这一个图标。

## 第一次安装

把下面这段话发给**能在你电脑上安装软件的 AI 助手**，例如 Codex 或 Claude Code。

> 请帮我安装 https://github.com/chenyuxiaojin/AgentBox 的 main 分支。按仓库 AGENTS.md 准备依赖，保留已有桌面和文件，不改系统代理。安装后只留一个 AgentBox Claude 启动图标，实测打开桌面并告诉我设置在哪里。

1. 助手会准备 Docker Desktop 和 Node.js。请自己确认系统授权和软件许可。首次安装建议预留 15 GB 空间。
2. 在本机安装窗口填入你自己的**混合端口**。在代理客户端里找「Mixed Port」，只填数字。没有配置过可以在窗口里查看引导。不要把订阅、验证码、密码或密钥发给助手。
3. 等待下载完成，进入桌面后自己登录 Claude。下次双击 **AgentBox Claude** 即可。请保留原安装目录，关闭窗口后桌面可能仍在后台运行。

![AgentBox Claude 桌面，右上角的设置已展开，显示文件夹共享、本机执行、网络线路、内存和维护入口](docs/student-desktop.png)

## 我想让 Claude 处理电脑上的文件

点 **设置 → 文件夹共享**，勾选你愿意开放的目录，点 **保存共享设置**。保存工作并确认重启后，在 Claude 的 Code 模式下选择 **Local**，点输入框下方的文件夹按钮，进入对应路径。界面语言随桌面环境而变化，文件夹按钮也可能显示为 *Sin carpeta*。

| 电脑上的文件夹 | Claude 文件选择器里的路径 |
| --- | --- |
| 桌面 | `/workspace/Desktop` |
| 下载 | `/workspace/Downloads` |
| 项目（个人目录下的「项目」） | `/workspace/code` |

**共享默认关闭。** 开启后桌面内的程序能读写整个选中目录，修改和删除会影响电脑上的原文件。取消勾选并保存即可停止共享。只想选文件时，保持「本机执行」关闭即可。

## 其他设置在哪里

| 想做什么 | 在右上角「设置」里点什么 |
| --- | --- |
| 查看线路或更换本机混合端口 | **网络线路**。原来受保护的固定线路不能从这里改写 |
| 调整这台桌面的内存 | **桌面内存上限**。新桌面默认 4 GB |
| 检查连接、备份数据、更新应用、修复桌面 | **检查、更新与修复**。重启前请保存工作 |
| 让隔离桌面里的程序使用 Mac 执行命令 | **本机执行 hostrun**。需符合条件的 Mac 桌面，并在 Mac 上单独授权 |
| 管理多个独立桌面 | Mac 上点 **多桌面管理台**。只有一台桌面时可以忽略 |

新装 Mac 版默认开启断网保护。桌面经指定端口联网，代理或网关不可用时，桌面不会自动切到电脑直连。**请确保代理客户端本身也关闭了直连回退。** 首次下载和系统依赖由电脑及 Docker 完成。安装程序不会替你改系统代理、DNS 或路由。

**本机执行默认关闭。** 授权后，桌面程序可以以你的身份在 Mac 上执行任意命令，访问共享目录以外的文件，使用 Mac 的网络，无需逐条确认。桌面的断网保护不覆盖这些命令。关闭文件夹共享不会撤销本机执行授权。

## 已有桌面或遇到问题

- 下载中断时，请助手在**原安装目录**重试。保留原数据卷、配置和图标。请勿重置 Docker 或新建空白桌面来代替原桌面。
- 安装目录、登录卷、备份和临时授权链接只供自己使用。分享给同学时发送 [GitHub 项目链接](https://github.com/chenyuxiaojin/AgentBox)。
- [Mac 安装、管理台和隔离说明](docs/mac.md) · [Windows 和旧学生版说明](docs/portable.md) · [给安装助手的操作步骤](AGENTS.md)

## 来源与许可

本项目由 [chenyuxiaojin](https://github.com/chenyuxiaojin) 基于 [GoldCage 金丝笼](https://github.com/jidouqie/goldcage/tree/8afb9f0be5236e43caec82423930ef809fff234c) 二次开发。原作者 **jidouqie（吉豆茄）**。保留[上游说明](UPSTREAM.md)、原始提交历史和 [PolyForm Noncommercial 1.0.0 许可](LICENSE)，仅限许可允许的非商业用途。[上游形象素材](docs/assets/README.md)另有使用说明。

Required Notice: Copyright 2026 jidouqie (https://github.com/jidouqie)
