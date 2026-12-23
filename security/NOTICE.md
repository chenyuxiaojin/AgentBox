# 容器内的浏览器沙箱

`browser.json` 基于 [Moby 默认 seccomp 配置](https://github.com/moby/profiles/blob/8c7b0d245fcc96dcb12ded02e1c2a976933cda90/seccomp/default.json)，原作者为 Moby 项目贡献者，按 [Apache 2.0](MOBY-LICENSE) 分发。原文件的 SHA-256 为 `3320527d4568265ac97a077609b1bfd4cfd0d789eeb9239b7e094b1526675406`。

AgentBox 在末尾追加四条带注释的规则，以支持 ARM64 环境中 Chromium 使用的用户、PID 和网络命名空间。规则只放行指定标志组合，保留默认的其他系统调用限制。相比默认容器，允许这些命名空间会增加内核暴露面。保留 Docker 的 no-new-privileges，不加入 SYS_ADMIN，不把 Docker 套接字挂入舱内，应用以普通用户运行。

参考 [Playwright 的 Chromium 沙箱说明](https://playwright.dev/docs/docker) 和 [Docker 的 seccomp 文档](https://docs.docker.com/engine/security/seccomp/)。遇到不兼容的 Docker 版本时先排查规则和内核条件，避免直接关闭沙箱。
