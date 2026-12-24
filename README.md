# AgentBox Claude

基于 [GoldCage 金丝笼](https://github.com/jidouqie/goldcage/tree/8afb9f0be5236e43caec82423930ef809fff234c) 的非商业衍生版。原作者 **jidouqie（吉豆茄）**，本分支由 chenyuxiaojin 二次开发。保留原始提交历史、桌面署名和 [PolyForm Noncommercial 1.0.0](LICENSE)。

Required Notice: Copyright 2026 jidouqie (https://github.com/jidouqie)

## 在 Mac 上使用

启动 Docker Desktop，双击 [启动](mac/start.command)，首次输入本机支持 HTTP 和 SOCKS5 的混合代理端口。浏览器打开 http://127.0.0.1:13100 。桌面本身没有登录保护，请勿对外转发。Claude 账号需在桌面中自行登录。

双击 [新建实例](mac/new-instance.command) 可配置另一条线路和独立的数据卷。端口从 13101 起分配。用 [停止](mac/stop.command) 选择要关闭的实例。各实例使用独立的项目名和默认数据卷。手动设置共享目录后，映射到同一路径的文件会互通。

每次桌面容器启动时，经该实例网关请求 ipwho.is，失败时尝试 ipinfo.io。查询方可见出口 IP。按返回的时区设置系统时间，按国家或地区选择默认语言和 Chrome 语言。IP 无法确定个人语言，多语言地区采用预设值，其他地区尝试系统语言表。无法确定可用地区时停止桌面初始化。切换代理线路后先停止再启动，直接刷新网页不会重新定位。分流规则可能使查询服务与 Claude 看到不同的出口。

可选的 hostrun 沿用 [上游说明](docs/architecture.md#9-宿主机通道hostrun可选)。默认不配置 Mac 远程登录。授权后舱内程序能以你的用户身份在 Mac 执行任意命令，无逐次确认。只向信任的实例授权。

[上游原始文档](UPSTREAM.md) 中固定美区、端口及项目名等描述对应原版。本分支在 Mac 上验证，Windows 脚本未经验证。
