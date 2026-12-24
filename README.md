# AgentBox Claude

基于 [GoldCage 金丝笼](https://github.com/jidouqie/goldcage/tree/8afb9f0be5236e43caec82423930ef809fff234c) 的非商业衍生版。原作者 **jidouqie（吉豆茄）**，本分支由 chenyuxiaojin 二次开发。保留原始提交历史、桌面署名和 [PolyForm Noncommercial 1.0.0](LICENSE)。

Required Notice: Copyright 2026 jidouqie (https://github.com/jidouqie)

## 交给 Agent 安装

复制下面这段话发给你的 Agent。

> 请在我的 Mac 上安装 https://github.com/chenyuxiaojin/AgentBox 的 main 分支。先读仓库里的 AGENTS.md 和 README.md，检查并准备 Docker Desktop、Node.js 和 Compose。首次安装先让我指定本机混合代理端口，检测 HTTP 和 SOCKS5 均通过后再创建桌面。已有 Claude 专属版请复用。若只有旧版 v0.3，请另建目录，保留旧数据。完成后验证 Claude Desktop、Claude Code 和浏览器入口，打开管理台并把桌面链接发给我。保留现有数据和系统代理，不开启 Mac 远程登录，不代我登录账号。

## 本机管理台

在 Mac 上安装 Node.js 20 或更新版本，启动 Docker Desktop，双击 [管理台.command](mac/管理台.command)。管理台只监听本机，通过启动器打开，地址栏里的裸地址不含管理授权。无需 npm install。

1. 点「添加代理」，填写线路名和本机混合端口，或局域网 IPv4:端口。无需订阅链接。两种协议分别通过代理请求 www.gstatic.com/generate_204，均通过才保存。此检测验证从 Mac 连通测试站点，不保证 Docker 内能连通或 Claude 可登录。
2. 点「新建实例」，选择线路并输入名称。首次建议使用 default。等待构建完成后点「打开桌面」。各实例独立分配本机端口和数据卷。
3. 更换线路前保存工作，停止对应实例，选择「切换代理」再启动。添加新线路不会更改运行中的实例，同一地址重新保存可改名。桌面时区在运行时读取。
4. 管理台后台服务在关闭浏览器后仍会运行，重新双击启动器可以再次进入。若异常中断留下 .manager/action.lock，先确认其中进程已退出且没有构建或启动任务，再移除该锁文件。

代理和本机管理会话保存在 Git 忽略的 .manager/、.env、proxy/sing-box.json 和 instances/。请勿把本地工作目录直接打包分享。请使用 Git 仓库链接。

### 命令行

在仓库根目录执行。下方端口仅为示例，按本机实际配置替换。

```sh
node manager/app.mjs probe --proxy 7890
node manager/app.mjs install --proxy 7890
node manager/app.mjs status
node manager/app.mjs open
```

安装命令已包含检测。若首次已在管理台保存唯一一条代理，可省略 --proxy 和端口。重复部署可用 `node manager/app.mjs install`，另开实例可用 `node manager/app.mjs install --proxy 7890 --name work`。首次下载和构建可能需 10–30 分钟或更久。若下载失败请检查本机 Docker 拉取镜像的网络、代理混合端口对 Docker 的可达性和磁盘空间，然后复用原配置重试。


## 原版脚本入口及运行边界

启动 Docker Desktop，双击 [启动](mac/start.command)，首次输入本机支持 HTTP 和 SOCKS5 的混合代理端口。浏览器打开 http://127.0.0.1:13100 。桌面本身没有登录保护，请勿对外转发。Claude 账号需在桌面中自行登录。

双击 [新建实例](mac/new-instance.command) 可配置另一条线路和独立的数据卷。端口从 13101 起分配。用 [停止](mac/stop.command) 选择要关闭的实例。各实例使用独立的项目名和默认数据卷。手动设置共享目录后，映射到同一路径的文件会互通。

每次桌面容器启动时，经该实例网关请求 ipwho.is，失败时尝试 ipinfo.io。查询方可见出口 IP。按返回的时区设置系统时间，按国家或地区选择默认语言和 Chrome 语言。IP 无法确定个人语言，多语言地区采用预设值，其他地区尝试系统语言表。无法确定可用地区时停止桌面初始化。切换代理线路后先停止再启动，直接刷新网页不会重新定位。分流规则可能使查询服务与 Claude 看到不同的出口。

可选的 hostrun 沿用 [上游说明](docs/architecture.md#9-宿主机通道hostrun可选)。默认不配置 Mac 远程登录。授权后舱内程序能以你的用户身份在 Mac 执行任意命令，无逐次确认。只向信任的实例授权。

[上游原始文档](UPSTREAM.md) 中固定美区、端口及项目名等描述对应原版。本分支在 Mac 上验证，Windows 脚本未经验证。
