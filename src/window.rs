//! Open a distinct browser window without putting the local bearer token on argv.
use super::*;

fn file_url(p: &Path) -> String {
    let mut out = "file://".to_string();
    for &c in p.as_os_str().as_encoded_bytes() {
        if c.is_ascii_alphanumeric() || b"/-_.~".contains(&c) {
            out.push(c as char)
        } else {
            out.push_str(&format!("%{c:02X}"))
        }
    }
    out
}
fn open_command() -> Command {
    let mut c = Command::new("/usr/bin/open");
    c.env_clear()
        .env("PATH", "/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin")
        .env("LANG", "en_US.UTF-8")
        .envs(
            ["HOME", "USER", "TMPDIR", "LOGNAME"]
                .into_iter()
                .filter_map(|k| env::var_os(k).map(|v| (k, v))),
        );
    c
}
pub fn open(path: &Path) -> Result {
    run(open_command().arg(path))
}
pub fn workbench(path: &Path) -> Result {
    let profile = root().join("browser");
    if profile.is_symlink() {
        return Err("浏览器数据目录不能使用符号链接".into());
    }
    fs::create_dir_all(&profile)?;
    for browser in ["Google Chrome", "Microsoft Edge", "Chromium"] {
        let bundle = PathBuf::from(format!("/Applications/{browser}.app"));
        if !bundle.is_dir() {
            continue;
        }
        let result = open_command()
            .arg("-na")
            .arg(bundle)
            .arg("--args")
            .arg(format!("--user-data-dir={}", profile.display()))
            .args([
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-sync",
                "--disable-background-networking",
                "--disable-extensions",
                "--window-size=1410,935",
            ])
            .arg(format!("--app={}", file_url(path)))
            .status()?;
        if result.success() {
            return Ok(());
        }
    }
    open(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn escaped_path() {
        assert_eq!(
            file_url(Path::new("/tmp/空 格/#.html")),
            "file:///tmp/%E7%A9%BA%20%E6%A0%BC/%23.html"
        )
    }
}
