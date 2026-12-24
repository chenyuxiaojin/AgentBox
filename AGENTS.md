# AgentBox Claude 部署说明

本分支用于 macOS 上的 Claude 隔离桌面。先阅读 README.md、LICENSE。保留 GoldCage 原作者 jidouqie 的署名、许可和 Required Notice。仅限许可允许的非商业用途。

## 接到安装请求时

1. 确认仓库根目录有 manager/app.mjs 和 mac/管理台.command。已有 Claude 专属版优先复用原目录。若发现 v0.3 或更早的 Rust 版，在新目录安装 main，不覆盖旧程序或数据。检查 macOS、Node.js 20 以上、Docker Desktop、docker compose version 和磁盘剩余空间。使用本机 Docker Unix 套接字。缺少依赖时在用户授权范围内安装。若需系统密码或接受许可，由用户在本机操作。启动 Docker Desktop 后等待 docker info 成功。
2. 运行 node manager/app.mjs status。已有默认实例时运行 node manager/app.mjs install 复用原配置。首次安装只需用户选定的本机 HTTP + SOCKS5 混合端口，或局域网 IPv4:端口。未知时只问这一项，可以打开 node manager/app.mjs open 让用户本地录入。不要索取订阅、口令、SSH 私钥，不扫描端口，不改系统代理。
3. 已知端口时执行 node manager/app.mjs install --proxy 端口号。将占位内容替换成用户选定的值。命令先验证两种协议，随后生成私有配置、创建独立数据卷、按需构建镜像并等待桌面就绪。首次下载可能耗时较长，不要重复启动。若用户在管理台只保存了一条线路，直接运行 node manager/app.mjs install 即可，无须查看地址。多开按需追加 --name work 等独立名称。
4. 运行 node manager/app.mjs status 检查实际端口、就绪状态和时区。使用 curl -fsS -o /dev/null http://127.0.0.1:实际端口/ 验证页面。默认实例可用 docker compose -p agentbox-claude --env-file .env exec -T desktop sh -c 'command -v claude-desktop && test -x /config/.local/bin/claude' 核对应用。命名实例改用 -p agentbox-claude-实例名 --env-file instances/实例名/.env。若应用安装失败如实报告，网页就绪不等于账号登录成功。
5. 运行 node manager/app.mjs open，交付管理台位置、浏览器桌面链接及验证结果。授权用户自行登录，不开启 Mac 远程登录、hostrun 或额外目录共享。失败时保留已有数据，不清理其他项目，不打印私有配置、令牌、完整环境变量或登录资料。

## 开发验证

运行 node --test manager/test.mjs 和 node manager/app.mjs status。多实例停启测试只用新建的空白实例，不操作已有登录桌面。
