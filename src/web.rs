//! Single-user loopback-only browser console. Credentials never travel to the guest.
use super::*;
use axum::{
    body::Body,
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        DefaultBodyLimit, Path as Param, State,
    },
    http::{HeaderMap, Request, StatusCode},
    middleware::{from_fn_with_state, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use std::{
    io::Read,
    os::fd::AsRawFd,
    process::Child,
    sync::{
        atomic::{AtomicBool, Ordering::SeqCst},
        Arc, Mutex,
    },
};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tower_http::services::ServeDir;
struct App {
    addr: String,
    token: String,
    tickets: Mutex<Vec<(String, Instant)>>,
    changing: Mutex<()>,
    exit: AtomicBool,
    refresh: AtomicBool,
    ready: AtomicBool,
}
type Shared = Arc<App>;
pub(crate) fn token() -> Result<String> {
    let mut b = [0u8; 32];
    fs::File::open("/dev/urandom")?.read_exact(&mut b)?;
    Ok(b.iter().map(|v| format!("{v:02x}")).collect())
}
async fn guard(State(s): State<Shared>, req: Request<Body>, next: Next) -> Response {
    let h = req.headers();
    let api = req.uri().path().starts_with("/api/");
    let auth = h
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        == Some(&s.token);
    if h.get("host").and_then(|x| x.to_str().ok()) != Some(&s.addr)
        || h.get("origin")
            .is_some_and(|o| o.as_bytes() != format!("http://{}", s.addr).as_bytes())
        || api && !auth
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    let mut r = next.run(req).await;
    let h = r.headers_mut();
    h.insert("Cache-Control", "no-store".parse().unwrap());
    h.insert("X-Content-Type-Options", "nosniff".parse().unwrap());
    h.insert("Referrer-Policy", "no-referrer".parse().unwrap());
    h.insert("Content-Security-Policy",format!("default-src 'self'; connect-src 'self' ws://{}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",s.addr).parse().unwrap());
    r
}
pub(crate) fn reply(r: Result<Value>) -> Json<Value> {
    match r {
        Ok(v) => Json(json!({"ok":true,"data":v})),
        Err(e) => {
            Json(json!({"ok":false,"message":e.to_string().chars().take(500).collect::<String>()}))
        }
    }
}
async fn ticket(State(s): State<Shared>) -> Json<Value> {
    let Ok(t) = token() else {
        return reply(Err("令牌生成失败".into()));
    };
    let mut a = s.tickets.lock().unwrap();
    a.retain(|(_, age)| age.elapsed().as_secs() < 12);
    if a.len() > 15 {
        a.remove(0);
    }
    a.push((t.clone(), Instant::now()));
    reply(Ok(json!(t)))
}
async fn screen(
    State(s): State<Shared>,
    Param(id): Param<String>,
    h: HeaderMap,
    ws: WebSocketUpgrade,
) -> Response {
    if h.get("origin").and_then(|v| v.to_str().ok()) != Some(&format!("http://{}", s.addr)) {
        return StatusCode::FORBIDDEN.into_response();
    }
    {
        let mut a = s.tickets.lock().unwrap();
        let Some(i) = a
            .iter()
            .position(|(t, age)| *t == id && age.elapsed().as_secs() < 12)
        else {
            return StatusCode::FORBIDDEN.into_response();
        };
        a.remove(i);
    }
    let Ok(sock) = tokio::net::UnixStream::connect(root().join("run/view.sock")).await else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    ws.max_message_size(8 * 1024 * 1024)
        .on_upgrade(move |conn| forward(conn, sock))
}
async fn forward(conn: WebSocket, sock: tokio::net::UnixStream) {
    let (mut send, mut recv) = conn.split();
    let (mut read, mut write) = sock.into_split();
    let downstream = async {
        let mut b = vec![0; 64 * 1024];
        while let Ok(n) = read.read(&mut b).await {
            if n == 0
                || send
                    .send(Message::Binary(b[..n].to_vec().into()))
                    .await
                    .is_err()
            {
                break;
            }
        }
    };
    let upstream = async {
        while let Some(Ok(m)) = recv.next().await {
            match m {
                Message::Binary(b) => {
                    if write.write_all(&b).await.is_err() {
                        break;
                    }
                }
                Message::Close(_) | Message::Text(_) => break,
                _ => {}
            }
        }
    };
    tokio::select! {_=downstream=>{},_=upstream=>{}}
}
pub(crate) fn guest(cmd: &str) -> Result<String> {
    output(link::command().args(["-T", "-n", GUEST, cmd]))
}
fn metrics(s: &App) -> Result<Value> {
    let mut runtime = Value::Null;
    if s.ready.load(SeqCst) && root().join("run/link.sock").exists() {
        if let Ok(m) = guest("/usr/local/bin/inspect") {
            runtime = serde_json::from_str(&m).unwrap_or(Value::Null);
        }
    }
    let pending = fs::read(root().join("run/request.json"))
        .ok()
        .and_then(|p| serde_json::from_slice::<Value>(&p).ok());
    Ok(
        json!({"busy":file("busy").exists(),"settings":cfg()?,"shell":r#"ssh -F "$HOME/Library/Application Support/AgentBox/ssh_config" agentbox"#,"guest":runtime,"tools":host::tools()["available"],"pending":pending,"version":env!("CARGO_PKG_VERSION")}),
    )
}
async fn status(State(s): State<Shared>) -> Json<Value> {
    reply(
        tokio::task::spawn_blocking(move || metrics(&s))
            .await
            .unwrap_or_else(|_| Err("状态读取失败".into())),
    )
}
fn reset(s: &App) -> Result {
    s.refresh.store(true, SeqCst);
    let t = Instant::now();
    while t.elapsed().as_secs() < 18 {
        if !s.refresh.load(SeqCst)
            && s.ready.load(SeqCst)
            && root().join("run/link.sock").exists()
            && guest("ss -ltnH |grep -q '127.0.0.1:18080 '").is_ok()
        {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(420));
    }
    Err("SSH 连接未恢复，检查容器日志。".into())
}
fn probe() -> Result<Value> {
    let code=guest("curl -q --proxy http://127.0.0.1:18080 --noproxy '' -fsS --max-time 10 https://www.cloudflare.com/cdn-cgi/trace | awk -F= '$1==\"colo\" {print $2}'")?;
    if code.len() != 3 || !code.bytes().all(|x| x.is_ascii_uppercase()) {
        // An unavailable diagnostic endpoint alone does not prove the proxy is down.
        guest("curl -q --proxy http://127.0.0.1:18080 --noproxy '' -fsS --max-time 10 -o /dev/null https://deb.debian.org/debian/")?;
        return Ok(json!({"node":null}));
    }
    Ok(json!({"node":code}))
}
fn rebuild(s: &App, conf: &Value) -> Result {
    if !engine::owned()? {
        return Err("找不到工作舱".into());
    }
    run(engine::compose(conf)?.args(["up", "-d", "--force-recreate", "--no-build", "studio"]))?;
    link::wait(25)?;
    engine::pin_key()?;
    reset(s)
}
fn clipboard(input: &Value) -> Result<Value> {
    let mode = input["mode"].as_str().unwrap_or("");
    match mode {
        "set" | "paste" => {
            let data = input["text"].as_str().ok_or("缺少粘贴文字")?;
            if data.is_empty() || data.len() > 131072 || data.chars().any(|c| c == '\0') {
                return Err("仅支持 1 至 128 KiB 的文字".into());
            }
            let mut child = link::command()
                .args([
                    "-T",
                    GUEST,
                    &format!("timeout 5 /usr/local/bin/clip {mode}"),
                ])
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()?;
            let wrote = child
                .stdin
                .take()
                .ok_or("输入通道没有就绪")?
                .write_all(data.as_bytes());
            let ok = child.wait()?;
            if !ok.success() || wrote.is_err() {
                return Err("未粘贴，请在舱内选中输入框后重试".into());
            }
            Ok(json!(true))
        }
        "get" | "copy" => {
            let res = link::command()
                .args([
                    "-T",
                    "-n",
                    GUEST,
                    &format!("timeout 5 /usr/local/bin/clip {mode}"),
                ])
                .output()?;
            if !res.status.success() || res.stdout.len() > 131072 {
                return Err("剪贴板不可用或超过 128 KiB".into());
            }
            Ok(json!(String::from_utf8(res.stdout)?))
        }
        _ => Err("不支持该剪贴板操作".into()),
    }
}
fn action_inner(s: &App, input: Value) -> Result<Value> {
    let op = input["op"].as_str().ok_or("缺少操作")?;
    let setting = cfg()?;
    if matches!(op, "settings" | "stop" | "exit" | "proxy" | "reconnect")
        && (file("busy").exists() || file("request.json").exists())
    {
        return Err("有本机任务正在执行或等待确认，暂时不能中断通道。".into());
    }
    match op {
        "answer" => {
            let id = input["id"].as_str().ok_or("缺少任务编号")?;
            let t: Value = serde_json::from_slice(
                &fs::read(root().join("run/request.json")).map_err(|_| "这个任务已结束")?,
            )?;
            if t["id"] != id
                || id.len() > 50
                || id.is_empty()
                || !id.bytes().all(|b| b.is_ascii_digit() || b == b'-')
            {
                return Err("与当前任务不符".into());
            }
            let allow = input["allow"].as_bool().ok_or("请选择是否允许")?;
            if allow && setting["jobs"] != true {
                return Err("接收任务已关闭".into());
            }
            let mut f = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(root().join(format!("run/answer-{id}")))
                .map_err(|_| "本次请求已处理")?;
            f.write_all(if allow { b"allow" } else { b"block" })?;
            return Ok(json!(true));
        }
        "probe" => return probe(),
        "activate" => {
            let id = input["id"].as_str().ok_or("无窗口编号")?;
            if id.len() != 10
                || !id.starts_with("0x")
                || !id.as_bytes()[2..].iter().all(u8::is_ascii_hexdigit)
            {
                return Err("窗口编号无效".into());
            }
            guest(&format!("wmctrl -k off; wmctrl -i -a {id}"))?;
            return Ok(json!(true));
        }
        "hide" => {
            guest("wmctrl -k on")?;
            return Ok(json!(true));
        }
        "clipboard" => return clipboard(&input),
        "shell" => {
            window::open(&engine::repo()?.join("scripts/连接终端.command"))?;
            return Ok(json!(true));
        }
        "find" => {
            let item = match input["dir"].as_str() {
                Some("work") => "work",
                Some("inbox") => "inbox",
                _ => return Err("共享目录不存在".into()),
            };
            window::open(Path::new(setting[item].as_str().ok_or("无效目录")?))?;
            return Ok(json!(true));
        }
        "launch" => {
            let app = input["app"].as_str().unwrap_or("");
            if ![
                "terminal", "code", "codex", "desktop", "browser", "files", "inbox",
            ]
            .contains(&app)
            {
                return Err("不支持的应用".into());
            }
            guest(&format!("/usr/local/bin/launch {app}"))?;
            return Ok(json!(true));
        }
        "demo" => {
            return Ok(json!(output(
                Command::new(env::current_exe()?).arg("demo")
            )?))
        }
        "exit" => {
            s.exit.store(true, SeqCst);
            return Ok(json!(true));
        }
        _ => {}
    }
    let _guard = s
        .changing
        .try_lock()
        .map_err(|_| "已有一项操作正在进行，请稍后再试")?;
    let mut updated = cfg()?;
    match op {
        "check" => return Ok(health::all()),
        "diagnose" => return diagnostics::compare(),
        "start" => {
            engine::up()?;
            reset(s)?;
        }
        "stop" => engine::stop()?,
        "reconnect" => reset(s)?,
        "jobs" => {
            updated["jobs"] = json!(input["enabled"].as_bool().ok_or("无效设置")?);
            engine::save(&updated)?;
        }
        "proxy" => {
            let port = input["port"].as_u64().ok_or("需要本机代理端口")?;
            engine::set_proxy(&port.to_string())?;
            match reset(s).and_then(|_| probe()) {
                Ok(result) => return Ok(result),
                Err(e) => {
                    engine::save(&updated)?;
                    let _ = reset(s);
                    return Err(format!("未能通过容器代理验证，已恢复之前的端口。{e}").into());
                }
            }
        }
        "settings" => {
            let previous = updated.clone();
            if input["confirm"] != true {
                return Err("请先确认重建工作舱".into());
            }
            for name in ["cpu", "ram", "work", "inbox", "scale"] {
                updated[name] = input[name].clone()
            }
            if updated == previous {
                return Ok(json!(false));
            }
            engine::save(&updated)?;
            if let Err(e) = rebuild(s, &updated) {
                engine::save(&previous)?;
                if let Err(err) = rebuild(s, &previous) {
                    return Err(format!("旧设置已恢复，重新启动失败。{err}").into());
                }
                return Err(format!("未能应用新设置，已回退。{e}").into());
            }
        }
        _ => return Err("无此操作".into()),
    }
    Ok(json!(true))
}
async fn action(State(s): State<Shared>, Json(input): Json<Value>) -> Json<Value> {
    reply(
        tokio::task::spawn_blocking(move || action_inner(&s, input))
            .await
            .unwrap_or_else(|_| Err("操作未完成".into())),
    )
}
fn file(name: &str) -> PathBuf {
    root().join("run").join(name)
}
fn spawn(sub: &str) -> Result<Child> {
    let p = root().join("logs").join(format!("{sub}.log"));
    if fs::metadata(&p).is_ok_and(|m| m.len() > 2_000_000) {
        let _ = fs::rename(&p, p.with_extension("log.old"));
    }
    let out = fs::OpenOptions::new().create(true).append(true).open(p)?;
    let mut cmd = Command::new(env::current_exe()?);
    use std::os::unix::process::CommandExt;
    Ok(cmd.arg(sub).env_clear()
        .env("HOME",home()).env("PATH","/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin")
        .env("LANG","en_US.UTF-8").envs(["USER","TMPDIR","LOGNAME"].into_iter().filter_map(|k|env::var_os(k).map(|v|(k,v))))
        .current_dir(engine::repo()?).stdin(Stdio::null()).stdout(out.try_clone()?).stderr(out)
        .process_group(0).spawn()?)
}
fn end_link(child: &mut Option<Child>) {
    if let Some(t) = child.as_mut() {
        if file("link.sock").exists() {
            let _ = link::command()
                .args(["-O", "exit", GUEST])
                .stdin(Stdio::null())
                .stderr(Stdio::null())
                .stdout(Stdio::null())
                .status();
        }
        for _ in 0..20 {
            if t.try_wait().ok().flatten().is_some() {
                break;
            }
            thread::sleep(Duration::from_millis(60));
        }
    }
    finish(child)
}
fn finish(child: &mut Option<Child>) {
    if let Some(mut c) = child.take() {
        let _ = c.kill();
        let _ = c.wait();
    }
}
fn running(proc: &mut Option<Child>) -> bool {
    if let Some(p) = proc {
        if let Ok(None) = p.try_wait() {
            return true;
        }
    }
    *proc = None;
    false
}
fn remove_sockets() {
    for p in ["link.sock", "view.sock"] {
        let _ = fs::remove_file(file(p));
    }
}
fn monitor(s: Shared) {
    // A previous controller might have exited before its multiplexed client.
    // The exclusive server lock guarantees this socket belongs to an old session.
    if file("link.sock").exists() {
        let _ = link::command()
            .args(["-O", "exit", GUEST])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        remove_sockets();
    }
    let mut tunnel = None;
    let mut broker = None;
    let mut after = Instant::now();
    while !s.exit.load(SeqCst) {
        if !running(&mut broker) {
            broker = spawn("broker").ok();
        }
        if s.refresh.load(SeqCst) {
            s.ready.store(false, SeqCst);
            end_link(&mut tunnel);
            remove_sockets();
            after = Instant::now() + Duration::from_millis(350);
            s.refresh.store(false, SeqCst);
        }
        if !running(&mut tunnel) {
            s.ready.store(false, SeqCst);
            if Instant::now() >= after {
                remove_sockets();
                if engine::owned().unwrap_or(false)
                    && output(engine::docker().args([
                        "inspect",
                        "-f",
                        "{{.State.Running}}",
                        engine::BOX,
                    ]))
                    .is_ok_and(|b| b == "true")
                {
                    tunnel = spawn("tunnel").ok();
                }
                after = Instant::now() + Duration::from_secs(4)
            }
        } else if file("link.sock").exists() && file("view.sock").exists() {
            s.ready.store(true, SeqCst);
        }
        thread::sleep(Duration::from_millis(300));
    }
    end_link(&mut tunnel);
    finish(&mut broker);
    remove_sockets();
    for p in ["host.sock", "request.json", "server.json", "open.html"] {
        let _ = fs::remove_file(file(p));
    }
}
fn lock() -> Result<Option<fs::File>> {
    let f = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(file("server.lock"))?;
    if unsafe { libc::flock(f.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) } != 0 {
        let e = std::io::Error::last_os_error();
        if e.kind() != std::io::ErrorKind::WouldBlock {
            return Err(e.into());
        }
        return Ok(None);
    }
    Ok(Some(f))
}
fn current() -> Option<(String, String)> {
    if lock().ok()?.is_some() {
        return None;
    }
    let cfg: Value = serde_json::from_slice(&fs::read(file("server.json")).ok()?).ok()?;
    let addr = cfg["address"]
        .as_str()?
        .parse::<std::net::SocketAddr>()
        .ok()?;
    let tok = cfg["token"].as_str()?;
    if !addr.ip().is_loopback() || tok.len() != 64 || !tok.bytes().all(|x| x.is_ascii_hexdigit()) {
        return None;
    }
    std::net::TcpStream::connect_timeout(&addr, Duration::from_millis(200)).ok()?;
    Some((addr.to_string(), tok.into()))
}
pub fn serve() -> Result {
    cfg()?;
    let _lock = lock()?.ok_or("本机控制台已在运行")?;
    let base = engine::repo()?;
    if !base.join("node_modules/@novnc/novnc/core/rfb.js").is_file() {
        return Err("缺少界面依赖，请运行安装脚本".into());
    }
    tokio::runtime::Builder::new_multi_thread().worker_threads(3).enable_all().build()?.block_on(async{
        let socket=match tokio::net::TcpListener::bind("127.0.0.1:17632").await{
            Ok(s)=>s,Err(e) if e.kind()==std::io::ErrorKind::AddrInUse=>tokio::net::TcpListener::bind("127.0.0.1:0").await?,
            Err(e)=>return Err(e.into())
        };
        let addr=socket.local_addr()?.to_string();
        let s=Arc::new(App{addr,token:token()?,tickets:Mutex::new(vec![]),changing:Mutex::new(()),exit:AtomicBool::new(false),refresh:AtomicBool::new(false),ready:AtomicBool::new(false)});
        let app=Router::new()
            .route("/api/clipboard-image",post(paste::receive).layer(DefaultBodyLimit::max(paste::LIMIT)))
            .route("/api/import",post(transfer::receive)).route("/api/state",get(status)).route("/api/action",post(action)).route("/api/ticket",post(ticket))
            .route("/display/{id}",get(screen))
            .nest_service("/vendor",ServeDir::new(base.join("node_modules/@novnc/novnc")))
            .fallback_service(ServeDir::new(base.join("ui"))).layer(DefaultBodyLimit::max(512 * 1024))
            .layer(from_fn_with_state(s.clone(),guard)).with_state(s.clone());
        let info=json!({"address":s.addr,"token":s.token,"pid":std::process::id()});
        atomic(&file("server.json"),&serde_json::to_vec(&info)?)?;
        let t=s.clone();
        let supervisor=thread::spawn(move||monitor(t));
        let close=s.clone();
        let end=async move{
            let mut term=tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).unwrap();
            tokio::select!{
                _=tokio::signal::ctrl_c()=>{},
                _=term.recv()=>{},
                _=async{while !close.exit.load(SeqCst){tokio::time::sleep(Duration::from_millis(200)).await}}=>{}
            };
            close.exit.store(true,SeqCst);
        };
        let result=axum::serve(socket,app).with_graceful_shutdown(end).await;
        s.exit.store(true,SeqCst);
        let _=supervisor.join();
        result?;
        Ok(())
    })
}
pub fn open_ui(open: bool) -> Result {
    cfg()?;
    if current().is_none() {
        spawn("serve")?;
    }
    for _ in 0..60 {
        if let Some((addr, tok)) = current() {
            let launch=format!("<!doctype html><meta charset=utf-8><meta name=referrer content=no-referrer><title>AgentBox</title><script>location.replace(\"http://{addr}/#{tok}\")</script>");
            atomic(&file("open.html"), launch.as_bytes())?;
            if open {
                window::workbench(&file("open.html"))?;
            }
            println!("AgentBox 本机控制台已启动。");
            return Ok(());
        }
        thread::sleep(Duration::from_millis(150));
    }
    Err("控制台启动失败，请检查 logs/serve.log".into())
}
fn local_action(input: Value) -> Result<Value> {
    let (addr, tok) = current().ok_or("本机控制台尚未运行")?;
    let mut c = std::net::TcpStream::connect(&addr)?;
    c.set_read_timeout(Some(Duration::from_secs(90)))?;
    let body = input.to_string();
    write!(c,"POST /api/action HTTP/1.1\r\nHost: {addr}\r\nAuthorization: Bearer {tok}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len())?;
    let mut bytes = vec![];
    c.take(16384).read_to_end(&mut bytes)?;
    let response = std::str::from_utf8(&bytes)?
        .split_once("\r\n\r\n")
        .ok_or("控制台响应无效")?
        .1;
    let value: Value = serde_json::from_str(response)?;
    if value["ok"] != true {
        return Err(value["message"]
            .as_str()
            .unwrap_or("操作未完成")
            .to_owned()
            .into());
    }
    Ok(value["data"].clone())
}
pub fn change_proxy(raw: &str) -> Result {
    let port = parse_port(raw)?;
    if current().is_some() {
        local_action(json!({"op":"proxy","port":port}))?;
        println!("端口已在 Mac 与工作舱中验证并应用。");
        Ok(())
    } else {
        engine::set_proxy(raw)?;
        println!("端口在 Mac 通过验证，下一次启动后生效。");
        Ok(())
    }
}
pub fn close_ui() -> Result {
    if current().is_some() {
        local_action(json!({"op":"exit"}))?;
        for _ in 0..65 {
            if lock()?.is_some() {
                return Ok(());
            }
            thread::sleep(Duration::from_millis(150));
        }
        return Err("控制台尚未退出".into());
    }
    Ok(())
}
