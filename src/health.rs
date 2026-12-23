//! The CLI and dashboard report the same checks. Never include unfiltered command errors.
use super::*;
type Probe = (&'static str, &'static str, &'static str);
const GUEST_TESTS:&[Probe]=&[
    ("SSH 登录",r#"test "$(id -un)" = maker"#,"核对专属公钥和主机身份"),
    ("桌面与应用菜单","xdpyinfo >/dev/null 2>&1 && pgrep -x xfwm4 >/dev/null && pgrep -x xfdesktop >/dev/null && (! test -e /opt/agentbox/desktop/panel.xml || (pgrep -x xfce4-panel >/dev/null && pgrep -x xfce4-session >/dev/null && test -x /usr/bin/xfce4-popup-whiskermenu && test -s /usr/local/share/applications/agentbox-work.desktop))","等几秒重试或重启工作舱"),
    ("项目读写",r#"cd /work && t=$(mktemp .ab-check-XXXXXX) && rm -- "$t""#,"检查 Mac 目录权限、磁盘与挂载"),
    ("素材只读","test -r /inbox && test ! -w /inbox","检查素材挂载的只读标志"),
    ("网络隔离","/usr/local/bin/isolated","存在其他活动网络或路由"),
    ("Linux 钥匙环","test -s ~/.local/share/keyrings/login.keyring && pgrep -f '^gnome-keyring-daemon' >/dev/null","核对 home 和 identity 数据卷，勿删除它们"),
    ("中文界面与输入","test -s /usr/share/locale/zh_CN/LC_MESSAGES/xfce4-terminal.mo && pgrep -x fcitx5 >/dev/null","核对语言包和 fcitx5 进程"),
    ("剪贴板","test -x /usr/local/bin/clip && command -v xclip >/dev/null && command -v xdotool >/dev/null","核对桌面输入组件"),
    ("SSH 代理环境",r#"test "$https_proxy" = http://127.0.0.1:18080"#,"SSH 命令未拿到舱内代理变量"),
    ("HTTPS 代理","curl -q -fsS --max-time 10 --noproxy '' -o /dev/null -x http://127.0.0.1:18080 https://deb.debian.org/debian/","检查指定的本机代理端口或重连 SSH"),
    ("本机任务通道","timeout 5 ab-mac tools >/dev/null","重新启动本机控制台"),
    ("Claude Desktop","test -x /usr/bin/claude-desktop && dpkg-query -W claude-desktop","重新构建应用层"),
    ("Claude Code","timeout 10 claude --version","检查命令与架构"),
    ("Codex","timeout 10 codex --version","检查命令与架构"),
    ("浏览器","if test -x /opt/agentbox/chrome/extension; then google-chrome-stable --version; else chromium --version; fi","检查浏览器安装情况"),
    ("浏览器沙箱",r#"set -eu
        d=$(mktemp -d /run/agentbox/browser-check-XXXXXX)
        trap 'rm -rf -- "$d"' EXIT
        browser=chromium
        if test -x /opt/agentbox/chrome/extension; then browser=google-chrome-stable; fi
        timeout 12 "$browser" --headless --disable-background-networking --disable-sync --no-first-run --disable-gpu --user-data-dir="$d" --dump-dom about:blank 2>/dev/null | grep -q '<body>'"#,"浏览器无法在沙箱中启动，核对 Docker 权限规则")
];

fn item(name: &str, pass: bool, note: &str) -> Value {
    json!({"name":name,"pass":pass,"note":note.chars().filter(|c|!c.is_control()||*c=='\t').take(100).collect::<String>()})
}
pub fn all() -> Value {
    let isolation = engine::inspect_runtime().is_ok();
    let mut values = vec![item(
        "Docker 配置",
        isolation,
        if isolation {
            "无外部端口 · 无特权"
        } else {
            "检查实例标记、端口、资源和目录"
        },
    )];
    let tz = engine::tz();
    let actual = web::guest("printf '%s' \"$TZ\"").unwrap_or_default();
    values.push(item(
        "时区",
        tz == actual,
        if tz == actual {
            &tz
        } else {
            "Mac 和工作舱的时区不同"
        },
    ));
    for &(label, cmd, hint) in GUEST_TESTS {
        let result = web::guest(cmd);
        let pass = result.is_ok();
        values.push(item(
            label,
            pass,
            &result.unwrap_or_else(|_| hint.to_owned()),
        ));
    }
    json!(values)
}
pub fn check() -> Result {
    engine::inspect_runtime()?;
    let start = Instant::now();
    loop {
        if root().join("run/link.sock").exists() && web::guest("pgrep -x xfdesktop >/dev/null && (! test -e /opt/agentbox/desktop/panel.xml || pgrep -x xfce4-panel >/dev/null) && pgrep -x fcitx5 >/dev/null && ss -ltnH |grep -q '127.0.0.1:18081 '").is_ok(){break}
        if start.elapsed() > Duration::from_secs(20) {
            return Err("尚未连好桌面、代理或本机通道，请启动工作舱和控制台后重试".into());
        }
        thread::sleep(Duration::from_millis(350));
    }
    let checks = all();
    let mut failures = 0;
    let list = checks.as_array().ok_or("状态无效")?;
    for x in list {
        let ok = x["pass"] == true;
        failures += usize::from(!ok);
        println!(
            "{}  {:<16} {}",
            if ok { "✓" } else { "×" },
            x["name"].as_str().unwrap_or(""),
            x["note"].as_str().unwrap_or("")
        );
    }
    if failures != 0 {
        return Err(format!("{failures} 项自检未通过").into());
    }
    println!("{} 项全部通过", list.len());
    Ok(())
}
