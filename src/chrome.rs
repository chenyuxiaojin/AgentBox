//! Only the local CLI may request a Web Store install. No extension or account data is shipped.
use super::*;

const STATUS: &str = "/opt/agentbox/chrome/extension status";

pub fn command(args: &[String]) -> Result {
    let [verb] = args else {
        return Err("用法：abctl chrome install | status | off".into());
    };
    if !matches!(verb.as_str(), "install" | "status" | "off") {
        return Err("用法：abctl chrome install | status | off".into());
    }
    engine::daemon()?;
    engine::inspect_runtime()?;
    web::guest("test -x /opt/agentbox/chrome/extension && test -x /usr/bin/google-chrome-stable")
        .map_err(|_| "请先启动带有 Google Chrome 的 AgentBox 镜像并检查 SSH 连接")?;
    if verb == "status" {
        println!("Claude in Chrome · {}", web::guest(STATUS)?);
        return Ok(());
    }
    run(engine::docker().args([
        "exec",
        "-u",
        "root",
        engine::BOX,
        "/opt/agentbox/chrome/extension",
        verb,
    ]))?;
    if verb == "off" {
        println!("已撤销自动安装。请在 Chrome 扩展程序页核对或停用现有扩展。");
        return Ok(());
    }
    web::guest("/usr/local/bin/launch browser")?;
    println!("等待舱内 Google Chrome 从官方商店安装 Claude…");
    let start = Instant::now();
    loop {
        let status = web::guest(STATUS)?;
        if status.starts_with("managed enabled ") || status.starts_with("managed disabled ") {
            println!("Claude in Chrome · {status}");
            if status.starts_with("managed disabled ") {
                println!("已安装，保留你在浏览器里的停用选择。");
            }
            return Ok(());
        }
        if start.elapsed() > Duration::from_secs(120) {
            return Err("安装配置已写入，尚未确认扩展。请检查代理及 chrome://extensions，再执行 abctl chrome status。".into());
        }
        thread::sleep(Duration::from_secs(2));
    }
}
