//! Docker workbench. The only browser listener is an authenticated loopback service.
use serde_json::{json, Value};
use std::os::unix::fs::PermissionsExt;
use std::{
    env, fs,
    io::Write,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

type Result<T = ()> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
mod chrome;
mod diagnostics;
mod engine;
mod health;
mod host;
mod link;
mod maintenance;
mod paste;
mod transfer;
mod web;
mod window;
const LOCAL_PROXY: u16 = 18080;
const GUEST: &str = "maker@agentbox";
fn home() -> PathBuf {
    PathBuf::from(env::var_os("HOME").expect("HOME 未设置"))
}
fn root() -> PathBuf {
    home().join("Library/Application Support/AgentBox")
}
fn cfg() -> Result<Value> {
    Ok(serde_json::from_slice(&fs::read(
        root().join("settings.json"),
    )?)?)
}
fn atomic(dest: &Path, data: &[u8]) -> Result {
    let tmp = dest.with_extension(format!("write-{}", web::token()?));
    let mut f = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&tmp)?;
    f.write_all(data)?;
    f.sync_all()?;
    fs::rename(tmp, dest)?;
    Ok(())
}
fn run(c: &mut Command) -> Result {
    let ok = c.status()?;
    if !ok.success() {
        return Err(format!("{} 退出 {ok}", c.get_program().to_string_lossy()).into());
    }
    Ok(())
}
fn output(c: &mut Command) -> Result<String> {
    let o = c.output()?;
    if !o.status.success() {
        return Err(format!(
            "{}: {}",
            c.get_program().to_string_lossy(),
            String::from_utf8_lossy(&o.stderr).trim()
        )
        .into());
    }
    Ok(String::from_utf8(o.stdout)?.trim().to_string())
}
fn value<'a>(args: &'a [String], name: &str) -> Option<&'a str> {
    args.windows(2)
        .find(|a| a[0] == name)
        .map(|a| a[1].as_str())
}
fn parse_port(s: &str) -> Result<u16> {
    let p = s.parse::<u16>()?;
    if p < 1024 {
        return Err("混合代理端口应在 1024–65535 之间".into());
    }
    Ok(p)
}
fn main() {
    unsafe {
        libc::umask(0o077);
    }
    if let Err(e) = main_cmd() {
        eprintln!("AgentBox · {e}");
        std::process::exit(1)
    }
}
fn main_cmd() -> Result {
    let args: Vec<_> = env::args().skip(1).collect();
    match args.first().map(String::as_str).unwrap_or("help") {
        "init" => engine::create(&args),
        "up" => engine::up(),
        "build" => maintenance::build(args.iter().any(|x| x == "--candidate")),
        "upgrade" | "rollback" => {
            maintenance::change(args[0] == "rollback", args.iter().any(|x| x == "--apply"))
        }
        "remove" => maintenance::remove(args.iter().any(|x| x == "--apply")),
        "start" => {
            engine::up()?;
            web::open_ui(!args.iter().any(|x| x == "--no-open"))
        }
        "diagnose" => {
            println!(
                "{}",
                serde_json::to_string_pretty(&diagnostics::compare()?)?
            );
            Ok(())
        }
        "check" => health::check(),
        "chrome" => chrome::command(&args[1..]),
        "ensure-image" => maintenance::install_image(),
        "proxy" => web::change_proxy(args.get(1).ok_or("需要本地混合端口")?),
        "ssh" => run(link::command()
            .args([if args.len() > 1 { "-T" } else { "-t" }, GUEST])
            .args(&args[1..])),
        "ssh-config" => {
            link::write_config()?;
            println!("{}", link::config_path().display());
            Ok(())
        }
        "sftp" => run(Command::new("/usr/bin/sftp")
            .arg("-F")
            .arg(link::config_path())
            .arg("agentbox")),
        "tunnel" => link::tunnel(),
        "broker" => host::broker(),
        "serve" => web::serve(),
        "open" => web::open_ui(!args.iter().any(|x| x == "--no-open")),
        "close" => web::close_ui(),
        "demo" => host::demo(),
        "wait" => link::wait(180),
        "shell" => run(link::command().args(["-t", GUEST, "cd /work && exec bash -l"])),
        "status" => {
            println!("{}", cfg()?);
            Ok(())
        }
        "path" => {
            println!("{}", root().display());
            Ok(())
        }
        "stop" => engine::stop(),
        "help" | "--help" => {
            println!("abctl init --proxy PORT | build [--candidate] | start [--no-open] | up | open [--no-open] | status | shell | ssh CMD | ssh-config | sftp | demo | check | chrome (install|status|off) | diagnose | proxy PORT | close | stop | upgrade --apply | rollback --apply | remove --apply");
            Ok(())
        }
        _ => Err("未知命令，请使用 abctl help".into()),
    }
}
