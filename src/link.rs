use super::*;

pub fn config_path() -> PathBuf {
    root().join("ssh_config")
}
pub fn write_config() -> Result {
    let path = config_path();
    const MARKER: &str = "# Managed by AgentBox. Use ssh -F with this file.";
    if path.exists() && !fs::read_to_string(&path)?.starts_with(MARKER) {
        return Err("检测到另一个 ssh_config 文件，未覆盖".into());
    }
    let config = format!(
        r#"{MARKER}
Host agentbox
    HostName agentbox
    User maker
    UserKnownHostsFile "~/Library/Application Support/AgentBox/known_hosts"
    GlobalKnownHostsFile /dev/null
    StrictHostKeyChecking yes
    UpdateHostKeys no
    IdentityFile "~/Library/Application Support/AgentBox/studio_ed25519"
    IdentityAgent none
    IdentitiesOnly yes
    BatchMode yes
    ForwardAgent no
    ConnectTimeout 5
    ServerAliveInterval 10
    ServerAliveCountMax 3
    LogLevel ERROR
    ControlPath "~/Library/Application Support/AgentBox/run/link.sock"
    ProxyCommand /Applications/Docker.app/Contents/Resources/bin/docker --context desktop-linux exec -i --user maker {} /usr/bin/nc -N -q 1 127.0.0.1 2222
"#,
        engine::BOX
    );
    if fs::read_to_string(&path).ok().as_deref() == Some(&config) {
        return Ok(());
    }
    atomic(&path, config.as_bytes())
}
pub fn command() -> Command {
    let mut c = Command::new("/usr/bin/ssh");
    c.env_clear().env("SHELL","/bin/sh").env("HOME",home())
        .env("PATH","/bin:/usr/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin:/Applications/Docker.app/Contents/Resources/bin")
        .env("LANG","en_US.UTF-8").envs(["USER","LOGNAME","TMPDIR","TERM"].into_iter().filter_map(|key|env::var_os(key).map(|v|(key,v))))
        .arg("-F").arg(config_path());
    c
}

pub fn wait(seconds: u64) -> Result {
    let start = Instant::now();
    loop {
        if command()
            .args(["-T", GUEST, "true"])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .status()?
            .success()
        {
            return Ok(());
        }
        if start.elapsed().as_secs() >= seconds {
            return Err("SSH 尚未就绪，请检查工作舱和密钥".into());
        }
        thread::sleep(Duration::from_secs(2));
    }
}
pub fn tunnel() -> Result {
    use std::os::unix::process::CommandExt;
    let port = cfg()?["proxy"].as_u64().ok_or("无代理端口")?;
    parse_port(&port.to_string())?;
    let fifo = root().join("run/host.sock");
    let view = root().join("run/view.sock");
    let err = command()
        .args([
            "-M",
            "-NT",
            "-o",
            "StreamLocalBindUnlink=yes",
            "-o",
            "ExitOnForwardFailure=yes",
            "-L",
            &format!("{}:127.0.0.1:5901", view.display()),
            "-R",
            &format!("127.0.0.1:{LOCAL_PROXY}:127.0.0.1:{port}"),
            "-R",
            &format!("127.0.0.1:18081:{}", fifo.display()),
            GUEST,
        ])
        .exec();
    Err(err.into())
}
