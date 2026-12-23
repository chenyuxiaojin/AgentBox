use super::*;
use std::os::unix::fs::MetadataExt;
pub const BOX: &str = "agentbox-v1-studio";
const DOCKER: &str = "/Applications/Docker.app/Contents/Resources/bin/docker";
pub const IMAGE: &str = "agentbox-local:dev";
const VOLUMES: [&str; 2] = ["agentbox_home_v1", "agentbox_identity_v1"];
pub fn repo() -> Result<PathBuf> {
    for p in env::current_exe()?.ancestors().take(5) {
        if p.join("compose.yaml").is_file() && p.join("ui").is_dir() {
            return Ok(p.to_path_buf());
        }
    }
    Err("找不到 AgentBox 的 compose.yaml 及 ui 资源".into())
}
fn dir(p: &Path) -> Result {
    if p.is_symlink() {
        return Err("请勿使用符号链接作为配置目录".into());
    }
    fs::create_dir_all(p)?;
    if p.metadata()?.uid() != unsafe { libc::getuid() } {
        return Err("文件夹不属于本机用户".into());
    }
    fs::set_permissions(p, fs::Permissions::from_mode(0o700))?;
    Ok(())
}
pub fn tz() -> String {
    let t = fs::read_link("/etc/localtime").unwrap_or_default();
    t.to_string_lossy()
        .split_once("zoneinfo/")
        .map_or("UTC".into(), |x| x.1.to_string())
}
fn machine(key: &str) -> Result<u64> {
    Ok(output(Command::new("/usr/sbin/sysctl").args(["-n", key]))?.parse()?)
}
pub fn probe(p: u16) -> Result {
    let code = output(Command::new("/usr/bin/curl").args([
        "-q",
        "--proxy",
        &format!("http://127.0.0.1:{p}"),
        "--noproxy",
        "",
        "-fsS",
        "--max-time",
        "12",
        "-o",
        "/dev/null",
        "-w",
        "%{http_code}",
        "https://deb.debian.org/debian/",
    ]))?;
    if !code.starts_with('2') && !code.starts_with('3') {
        return Err("该端口未通过 HTTP 代理测试".into());
    }
    Ok(())
}
pub fn validate_paths(work: &Path, inbox: &Path) -> Result {
    let user = home().canonicalize()?;
    let forbidden = [
        root(),
        user.join(".ssh"),
        user.join(".gnupg"),
        user.join(".aws"),
        user.join(".config"),
        user.join(".docker"),
        user.join("Library"),
        user.join(".codex"),
        user.join(".claude"),
    ];
    for p in [work, inbox] {
        if !p.is_absolute()
            || !p.is_dir()
            || p.canonicalize()? != p
            || p == user
            || !p.starts_with(&user)
            || p.to_string_lossy().chars().any(|c| c.is_control())
            || forbidden
                .iter()
                .any(|f| p.starts_with(f) || f.starts_with(p))
        {
            return Err(
                "请在个人目录中选择实际项目文件夹，不能选择家目录、系统库、凭据目录或符号链接"
                    .into(),
            );
        }
    }
    if work.starts_with(inbox) || inbox.starts_with(work) {
        return Err("项目与只读素材目录不能重叠".into());
    }
    Ok(())
}
pub fn save(s: &Value) -> Result {
    if !matches!(s["scale"].as_u64().unwrap_or(2), 1 | 2) {
        return Err("只能设置 1 倍或 2 倍缩放".into());
    }
    let port = s["proxy"].as_u64().ok_or("代理未指定")?;
    parse_port(&port.to_string())?;
    if !(2..=8).contains(&s["cpu"].as_u64().unwrap_or(0))
        || ![2048, 2560, 3072, 4096, 6144, 8192].contains(&s["ram"].as_u64().unwrap_or(0))
    {
        return Err("资源配置无效".into());
    }
    validate_paths(
        Path::new(s["work"].as_str().unwrap_or("")),
        Path::new(s["inbox"].as_str().unwrap_or("")),
    )?;
    atomic(
        &root().join("settings.json"),
        &serde_json::to_vec_pretty(s)?,
    )
}
pub fn set_proxy(raw: &str) -> Result {
    let p = parse_port(raw)?;
    probe(p)?;
    let mut s = cfg()?;
    s["proxy"] = json!(p);
    save(&s)
}
pub fn create(args: &[String]) -> Result {
    if !cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        return Err("当前版本仅测试 Apple 芯片 Mac".into());
    }
    let d = root();
    if d.exists() && !d.join(".agentbox-managed").exists() {
        return Err("数据目录已被其他程序使用，请勿覆盖".into());
    }
    dir(&d)?;
    if !d.join(".agentbox-managed").exists() {
        atomic(&d.join(".agentbox-managed"), b"AgentBox Docker v1\n")?;
    }
    for f in ["run", "logs"] {
        dir(&d.join(f))?;
    }
    if d.join("run/view.sock").as_os_str().len() >= 104 {
        return Err("用户目录太长，无法建立本地显示通道".into());
    }
    let setting = d.join("settings.json");
    if !setting.exists() {
        let p =
            parse_port(value(args, "--proxy").ok_or("请用 --proxy 指定本机 HTTP 或混合代理端口")?)?;
        probe(p)?;
        let w = home().join("AgentBox");
        if w.is_symlink() {
            return Err("工作区不能是符号链接".into());
        }
        let work = w.join("项目");
        let inbox = w.join("素材");
        for f in [&work, &inbox] {
            if f.is_symlink() || (f.exists() && fs::read_dir(f)?.next().is_some()) {
                return Err(format!("{} 已有文件。请保留原文件，另选空目录", f.display()).into());
            }
            dir(f)?;
        }
        let cpu = machine("hw.logicalcpu")?;
        let mem = machine("hw.memsize")? >> 30;
        save(
            &json!({"schema":1,"cpu":if cpu>=12{4}else{2},"ram":if mem>=16{4096}else{2560},
                "proxy":p,"work":work,"inbox":inbox,"jobs":true,"timezone":tz(),"scale":2}),
        )?;
    } else {
        let mut s = cfg()?;
        if s.get("scale").is_none() {
            s["scale"] = json!(2)
        }
        if let Some(p) = value(args, "--proxy") {
            if parse_port(p)? as u64 != s["proxy"].as_u64().unwrap_or(0) {
                return Err("检测到已有工作舱，未改变原线路。切换请使用 proxy 命令".into());
            }
        }
        save(&s)?;
    }
    let key = d.join("studio_ed25519");
    if !key.exists() {
        if d.join("known_hosts").exists() {
            return Err("缺少原 SSH 密钥，请先恢复备份".into());
        }
        run(Command::new("/usr/bin/ssh-keygen")
            .args(["-q", "-t", "ed25519", "-N", "", "-C", "AgentBox", "-f"])
            .arg(&key))?;
    }
    if !d.join("studio_ed25519.pub").is_file() {
        return Err("工作舱公钥缺失".into());
    }
    link::write_config()?;
    println!("配置已就绪，私钥只保存在此 Mac。");
    Ok(())
}
pub fn docker() -> Command {
    let mut c = Command::new(DOCKER);
    c.args(["--context", "desktop-linux"]);
    c.env_clear();
    for key in ["HOME", "USER", "LOGNAME", "TMPDIR"] {
        if let Some(value) = env::var_os(key) {
            c.env(key, value);
        }
    }
    c.env("LANG", "en_US.UTF-8");
    c.env("PATH","/Applications/Docker.app/Contents/Resources/bin:/usr/local/bin:/opt/homebrew/bin:/bin:/usr/bin:/usr/sbin:/sbin").env("COMPOSE_DISABLE_ENV_FILE","true");
    c
}
pub fn daemon() -> Result {
    if !Path::new(DOCKER).is_file() {
        return Err("未找到 Docker Desktop，请先安装并完成首次设置".into());
    }
    let local = || -> Result<bool> {
        let inspect = docker()
            .args([
                "context",
                "inspect",
                "desktop-linux",
                "--format",
                "{{.Endpoints.docker.Host}}",
            ])
            .output()?;
        if !inspect.status.success() {
            return Ok(false);
        }
        let host = String::from_utf8(inspect.stdout)?;
        if !host.trim().starts_with("unix:///") {
            return Err("desktop-linux 未指向本机 Unix 套接字，未连接其他 Docker 主机".into());
        }
        Ok(true)
    };
    let ok = || {
        docker()
            .args(["info", "--format", "{{.ServerVersion}}"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
    };
    if local()? && ok() {
        return Ok(());
    }
    eprintln!("正在启动 Docker Desktop，其他设置了自动重启的容器也会由 Docker 恢复。");
    let mut c = Command::new("/usr/bin/open");
    c.env_clear();
    for k in ["HOME", "USER", "LOGNAME", "TMPDIR"] {
        if let Some(v) = env::var_os(k) {
            c.env(k, v);
        }
    }
    c.env("PATH", "/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin")
        .env("LANG", "en_US.UTF-8");
    run(c.args(["-gj", "-a", "Docker"]))?;
    for _ in 0..60 {
        thread::sleep(Duration::from_secs(2));
        if local()? && ok() {
            return Ok(());
        }
    }
    Err("Docker Desktop 两分钟内没有响应，查看 Docker 设置或运行日志。未重置 Docker。".into())
}
pub fn build_as(name: &str) -> Result {
    let s = cfg()?;
    let port = parse_port(&s["proxy"].to_string())?;
    probe(port)?;
    let mut c = docker();
    c.current_dir(repo()?).args(["build", "--progress=plain"]);
    for k in ["http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY"] {
        c.args(["--build-arg", k])
            .env(k, format!("http://host.docker.internal:{port}"));
    }
    run(c.args(["-t", name, "."]))
}
pub fn compose(s: &Value) -> Result<Command> {
    let mut c = docker();
    c.current_dir(repo()?).args([
        "compose",
        "--project-name",
        "agentbox-v1",
        "-f",
        "compose.yaml",
    ]);
    validate_paths(
        Path::new(s["work"].as_str().unwrap_or("")),
        Path::new(s["inbox"].as_str().unwrap_or("")),
    )?;
    for (k, v) in [
        ("AB_WORK", "work"),
        ("AB_INBOX", "inbox"),
        ("AB_TZ", "timezone"),
    ] {
        c.env(k, s[v].as_str().ok_or("配置不完整")?);
    }
    c.env("AB_CPU", s["cpu"].to_string())
        .env("AB_RAM", s["ram"].to_string())
        .env("AB_SCALE", s["scale"].as_u64().unwrap_or(2).to_string())
        .env("AB_PUB", root().join("studio_ed25519.pub"))
        .env("AB_IMAGE", IMAGE);
    Ok(c)
}
pub fn owned() -> Result<bool> {
    let o=docker().args(["inspect","--type=container","--format","{{index .Config.Labels \"app.agentbox.owner\"}}/{{index .Config.Labels \"com.docker.compose.project\"}}",BOX]).output()?;
    if o.status.success() {
        if String::from_utf8_lossy(&o.stdout).trim() != "local-v1/agentbox-v1" {
            return Err("同名容器不属于 AgentBox，已停止操作".into());
        }
        return Ok(true);
    }
    let e = String::from_utf8_lossy(&o.stderr);
    if e.contains("No such") {
        Ok(false)
    } else {
        Err("Docker 未就绪，无法确认工作舱".into())
    }
}
pub fn pin_key() -> Result {
    let k = output(docker().args(["exec", BOX, "cat", "/var/lib/agentbox/host_key.pub"]))?;
    let mut pieces = k.split_whitespace();
    let alg = pieces.next().unwrap_or_default();
    let data = pieces.next().unwrap_or_default();
    if alg != "ssh-ed25519"
        || data.len() < 48
        || !data
            .chars()
            .all(|x| x.is_ascii_alphanumeric() || "+/=".contains(x))
    {
        return Err("SSH 主机公钥无效".into());
    }
    let hostkey = format!("agentbox {alg} {data}\n");
    let p = root().join("known_hosts");
    if p.exists() {
        if fs::read_to_string(&p)? != hostkey {
            return Err("工作舱身份与本机记录不同，未自动覆盖。请先确认数据卷。".into());
        }
    } else {
        atomic(&p, hostkey.as_bytes())?;
    }
    Ok(())
}
pub fn up() -> Result {
    daemon()?;
    link::write_config()?;
    let s = cfg()?;
    let _ = owned()?;
    for name in VOLUMES {
        let o = docker()
            .args([
                "volume",
                "inspect",
                "--format",
                "{{index .Labels \"com.docker.compose.project\"}}",
                name,
            ])
            .output()?;
        if o.status.success() && String::from_utf8_lossy(&o.stdout).trim() != "agentbox-v1" {
            return Err("发现非本项目的同名卷".into());
        }
    }
    run(compose(&s)?.args(["up", "--no-recreate", "-d", "studio"]))?;
    for _ in 0..36 {
        let ok = docker()
            .args(["exec", BOX, "test", "-s", "/var/lib/agentbox/host_key.pub"])
            .stderr(Stdio::null())
            .status()?;
        if ok.success() {
            pin_key()?;
            return link::wait(25);
        }
        thread::sleep(Duration::from_millis(500));
    }
    Err("桌面未启动，请查看日志。未触及其他容器。".into())
}
pub fn stop() -> Result {
    if root().join("run/request.json").exists() || root().join("run/busy").exists() {
        return Err("有本机任务正在执行或等待确认，请结束后再停止".into());
    }
    if owned()? {
        run(docker().args(["stop", "-t", "20", BOX]))?
    }
    Ok(())
}
pub fn inspect_runtime() -> Result {
    if !owned()? {
        return Err("未找到 AgentBox 工作舱".into());
    }
    let source = output(docker().args(["inspect", "--type=container", BOX]))?;
    let list: Value = serde_json::from_str(&source)?;
    let c = &list[0];
    let h = &c["HostConfig"];
    let s = cfg()?;
    if c["State"]["Running"] != true {
        return Err("工作舱未运行".into());
    }
    if h["NetworkMode"] != "none"
        || h["Privileged"] != false
        || h["PortBindings"].as_object().is_some_and(|x| !x.is_empty())
        || h["CapAdd"].as_array().is_some_and(|x| !x.is_empty())
        || !h["SecurityOpt"].as_array().is_some_and(|v| {
            v.iter().any(|x| {
                x.as_str()
                    .unwrap_or_default()
                    .starts_with("no-new-privileges")
            })
        })
    {
        return Err("网络或容器权限与本项目不一致".into());
    }
    if h["Memory"].as_u64() != s["ram"].as_u64().and_then(|n| n.checked_mul(1048576))
        || h["NanoCpus"].as_u64() != s["cpu"].as_u64().and_then(|n| n.checked_mul(1_000_000_000))
    {
        return Err("工作舱实际资源与设置不一致".into());
    }
    let mounts = c["Mounts"].as_array().ok_or("缺少挂载")?;
    let matches = |path: &str, field: &str, value: &Value, write: bool| {
        mounts
            .iter()
            .any(|m| m["Destination"] == path && m[field] == *value && m["RW"] == write)
    };
    if mounts.len() != 5
        || !matches("/work", "Source", &s["work"], true)
        || !matches("/inbox", "Source", &s["inbox"], false)
        || !matches(
            "/run/agentbox.pub",
            "Source",
            &json!(root().join("studio_ed25519.pub")),
            false,
        )
        || !matches("/home/maker", "Name", &json!(VOLUMES[0]), true)
        || !matches("/var/lib/agentbox", "Name", &json!(VOLUMES[1]), true)
    {
        return Err("挂载不符合声明的两个目录、两个数据卷和公钥".into());
    }
    Ok(())
}
