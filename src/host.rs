//! A container can query tool availability and request runs, never log into the Mac.
//! Requests are serialized and approvals live outside both shared directories.
use super::*;
use std::{
    io::{BufRead, BufReader, Read},
    os::unix::{
        net::{UnixListener, UnixStream},
        process::CommandExt,
    },
    sync::mpsc,
    time::{SystemTime, UNIX_EPOCH},
};
const TOOLS: &[&str] = &[
    "ffmpeg", "ffprobe", "node", "npm", "git", "swift", "blender", "python3",
];
fn bins() -> Vec<PathBuf> {
    vec![
        "/opt/homebrew/bin".into(),
        "/usr/local/bin".into(),
        "/usr/bin".into(),
        "/bin".into(),
        home().join(".local/bin"),
        home().join(".npm-global/bin"),
        "/Applications/Blender.app/Contents/MacOS".into(),
    ]
}
fn executable(name: &str) -> Option<PathBuf> {
    if !TOOLS.contains(&name) {
        return None;
    }
    bins().into_iter().map(|p| p.join(name)).find(|p| {
        p.is_file()
            && p.metadata()
                .is_ok_and(|m| m.permissions().mode() & 0o111 != 0)
    })
}
pub fn tools() -> Value {
    json!({"available":TOOLS.iter().filter(|s|executable(s).is_some()).collect::<Vec<_>>()})
}
fn id() -> String {
    format!(
        "{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    )
}
fn visible(s: &str) -> bool {
    !s.chars().any(|c|c.is_control() || matches!(c,'\u{200b}'..='\u{200f}'|'\u{202a}'..='\u{202e}'|'\u{2060}'..='\u{206f}'|'\u{feff}'))
}
fn dir(base: &Path, rel: &str) -> Result<PathBuf> {
    if !visible(rel)
        || Path::new(rel).components().any(|p| {
            !matches!(
                p,
                std::path::Component::Normal(_) | std::path::Component::CurDir
            )
        })
    {
        return Err("必须在 /work 内运行".into());
    }
    let target = base.join(rel);
    let real = target.canonicalize()?;
    if !real.starts_with(base) || real != target || !real.is_dir() {
        return Err("工作路径不匹配，不能通过符号链接跳出共享区".into());
    }
    Ok(real)
}
fn argv(input: &Value) -> Result<Vec<String>> {
    let a = input.as_array().ok_or("缺少命令")?;
    if a.is_empty() || a.len() > 48 {
        return Err("参数数量应为 1 到 48 个".into());
    }
    a.iter()
        .map(|item| {
            let s = item.as_str().ok_or("不是字符串")?;
            if !visible(s) || s.len() > 1024 {
                return Err("参数包含控制字符或过长".into());
            }
            Ok(s.to_string())
        })
        .collect()
}
fn translate(args: &[String], s: &Value) -> Result<Vec<String>> {
    args.iter()
        .map(|item| {
            for (prefix, key) in [("/work", "work"), ("/inbox", "inbox")] {
                if let Ok(rel) = Path::new(item).strip_prefix(prefix) {
                    let base = Path::new(s[key].as_str().ok_or("共享路径不存在")?);
                    let mut path = base.to_path_buf();
                    for part in rel.components() {
                        match part {
                            std::path::Component::CurDir => continue,
                            std::path::Component::Normal(name) => path.push(name),
                            _ => return Err("路径不能跳出挂载点".into()),
                        }
                        if path.is_symlink() {
                            return Err("不对符号链接做本机路径映射".into());
                        }
                    }
                    return Ok(path.to_str().ok_or("路径无法显示")?.to_owned());
                }
            }
            Ok(item.clone())
        })
        .collect()
}
struct Busy;
impl Drop for Busy {
    fn drop(&mut self) {
        let _ = fs::remove_file(root().join("run/busy"));
    }
}
fn approve(cwd: &Path, exe: &Path, args: &[String]) -> Result {
    let job = id();
    let loc = root().join("run");
    let ticket = loc.join("request.json");
    let response = loc.join(format!("answer-{job}"));
    let detail = json!({"id":job,"cwd":cwd,"program":exe,"args":args});
    atomic(&ticket, &serde_json::to_vec(&detail)?)?;
    let t = Instant::now();
    let mut okay = false;
    while t.elapsed() < Duration::from_secs(90) {
        if let Ok(v) = fs::read_to_string(&response) {
            okay = v == "allow";
            break;
        }
        thread::sleep(Duration::from_millis(200));
    }
    let _ = fs::remove_file(ticket);
    let _ = fs::remove_file(response);
    if !okay {
        return Err("Mac 未批准本次执行或等待已超时".into());
    }
    Ok(())
}
fn invoke(command: &mut Command, limit: u64) -> Result<Value> {
    let mut child = command
        .env_clear()
        .env("HOME", home())
        .env("PATH", env::join_paths(bins())?)
        .env("LC_ALL", "en_US.UTF-8")
        .env("LANG", "en_US.UTF-8")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .process_group(0)
        .spawn()?;
    let pid = child.id() as i32;
    let (send, recv) = mpsc::channel();
    let a: Box<dyn Read + Send> = Box::new(child.stdout.take().unwrap());
    let b: Box<dyn Read + Send> = Box::new(child.stderr.take().unwrap());
    for (k, mut pipe) in [("stdout", a), ("stderr", b)] {
        let dest = send.clone();
        thread::spawn(move || {
            let mut buf = [0; 8192];
            let mut keep = Vec::new();
            let mut total = 0;
            while let Ok(n) = pipe.read(&mut buf) {
                if n == 0 {
                    break;
                }
                total += n;
                keep.extend_from_slice(&buf[..n.min(65536 - keep.len())]);
            }
            let mut text = String::from_utf8_lossy(&keep).into_owned();
            if total > 65536 {
                text.push_str("\n[仅显示前 64 KiB]")
            }
            let _ = dest.send((k, text));
        });
    }
    drop(send);
    let t = Instant::now();
    let code = loop {
        if let Some(s) = child.try_wait()? {
            break s.code().unwrap_or(1);
        }
        if t.elapsed().as_secs() > limit {
            unsafe {
                libc::kill(-pid, libc::SIGKILL);
            }
            child.wait()?;
            return Err("本机任务运行超时，已终止本次任务".into());
        }
        thread::sleep(Duration::from_millis(75));
    };
    let mut result = json!({"code":code,"elapsed_ms":t.elapsed().as_millis() as u64});
    for _ in 0..2 {
        if let Ok((key, v)) = recv.recv_timeout(Duration::from_secs(2)) {
            result[key] = json!(v)
        }
    }
    Ok(result)
}
// Only the host can request a demo. The guest does not choose input or output flags.
pub fn demo() -> Result {
    let ff = executable("ffmpeg").ok_or("Mac 未找到 FFmpeg")?;
    let cfg = cfg()?;
    let work = PathBuf::from(cfg["work"].as_str().ok_or("缺少工作区")?);
    let filename = format!("AgentBox-demo-{}.mp4", id());
    let dest = work.join(&filename);
    let report = invoke(
        Command::new(ff)
            .current_dir(&work)
            .args([
                "-nostdin",
                "-n",
                "-v",
                "error",
                "-f",
                "lavfi",
                "-i",
                "testsrc2=size=640x360:rate=24:duration=2",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:duration=2",
                "-af",
                "volume=0.1",
                "-vcodec",
                "libx264",
                "-preset",
                "fast",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-movflags",
                "+faststart",
            ])
            .arg(&dest),
        30,
    )?;
    if report["code"] != 0 {
        return Err(format!("FFmpeg 失败 {}", report["stderr"]).into());
    }
    println!("{filename}");
    Ok(())
}
fn handle(stream: &UnixStream) -> Result<Value> {
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    stream.set_write_timeout(Some(Duration::from_secs(5)))?;
    let mut buf = String::new();
    BufReader::new(stream).take(8193).read_line(&mut buf)?;
    if buf.len() > 8192 || !buf.ends_with('\n') {
        return Err("任务说明过长或不完整".into());
    }
    let req: Value = serde_json::from_str(&buf)?;
    let s = cfg()?;
    match req["action"].as_str() {
        Some("tools") => Ok(tools()),
        Some("run") => {
            if s["jobs"] != true {
                return Err("请先在 Mac 的 AgentBox 设置中开启「接收本机任务」".into());
            }
            let args = argv(&req["args"])?;
            let bin =
                executable(&args[0]).ok_or("本机工具不可用，使用 ab-mac tools 查看可用工具")?;
            let root = PathBuf::from(s["work"].as_str().ok_or("缺少目录")?);
            let sub = req["cwd"].as_str().ok_or("缺少工作目录")?;
            let cwd = dir(&root, sub)?;
            let mapped = translate(&args[1..], &s)?;
            approve(&cwd, &bin, &mapped)?;
            let next = cfg()?;
            if next["jobs"] != true
                || next["work"] != s["work"]
                || next["inbox"] != s["inbox"]
                || dir(&root, sub)? != cwd
                || translate(&args[1..], &next)? != mapped
            {
                return Err("目录或授权已变更".into());
            }
            atomic(&super::root().join("run/busy"), b"running\n")?;
            let _busy = Busy;
            let mut report = invoke(Command::new(bin).current_dir(cwd).args(&mapped), 1800)?;
            for key in ["stdout", "stderr"] {
                if let Some(value) = report[key].as_str() {
                    let mut text = value.to_owned();
                    for (src, dst) in [("work", "/work"), ("inbox", "/inbox")] {
                        text = text.replace(s[src].as_str().unwrap_or("/not-set"), dst);
                    }
                    text = text.replace(home().to_string_lossy().as_ref(), "~");
                    report[key] = json!(text);
                }
            }
            Ok(report)
        }
        _ => Err("不支持该操作".into()),
    }
}
pub fn broker() -> Result {
    let socket = root().join("run/host.sock");
    let _ = fs::remove_file(root().join("run/request.json"));
    let _ = fs::remove_file(root().join("run/busy"));
    let _ = fs::remove_file(&socket);
    let listener = UnixListener::bind(&socket)?;
    fs::set_permissions(&socket, fs::Permissions::from_mode(0o600))?;
    let parent = unsafe { libc::getppid() };
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(3));
        if unsafe { libc::getppid() } != parent {
            std::process::exit(0)
        }
    });
    for client in listener.incoming() {
        let Ok(mut c) = client else { continue };
        let response = match handle(&c) {
            Ok(v) => v,
            Err(e) => json!({"code":1,"error":e.to_string()}),
        };
        let _ = writeln!(c, "{response}");
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounded() {
        assert!(!visible("ok\n-rf"));
        assert!(!visible("abc\u{202e}txt"));
        assert!(argv(&json!(["node", "项目 2"])).is_ok());
        assert!(argv(&json!([null])).is_err());
        assert!(argv(&json!([])).is_err());
    }
    #[test]
    fn mount_translation() {
        let s = json!({"work":"/mock/project","inbox":"/mock/source"});
        let v = translate(
            &[
                "/work/my file.txt".into(),
                "/inbox/片段.mp4".into(),
                "/workflow".into(),
                "relative".into(),
            ],
            &s,
        )
        .unwrap();
        assert_eq!(
            v,
            vec![
                "/mock/project/my file.txt",
                "/mock/source/片段.mp4",
                "/workflow",
                "relative"
            ]
        );
        assert!(translate(&["/work/../credentials".into()], &s).is_err());
    }
    #[test]
    fn tools_only() {
        assert!(executable("sh").is_none());
        assert!(executable("../../foo").is_none());
    }
    #[test]
    fn path_escape() {
        let root = env::temp_dir().canonicalize().unwrap();
        assert!(dir(&root, "..").is_err());
        assert!(dir(&root, "/etc").is_err());
        assert!(dir(&root, "").is_ok());
    }
}
