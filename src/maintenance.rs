//! Explicit upgrades. Keep an image ID and a local rollback tag until a later successful swap.
use super::*;

const NEXT: &str = "agentbox-local:candidate";
const PREVIOUS: &str = "agentbox-local:previous";

fn image_id(name: &str) -> Result<String> {
    let id = output(engine::docker().args(["image", "inspect", "-f", "{{.Id}}", name]))?;
    if !id.starts_with("sha256:")
        || id.len() != 71
        || !id[7..].bytes().all(|b| b.is_ascii_hexdigit())
    {
        return Err("无法核对镜像标识".into());
    }
    Ok(id)
}
fn marker(name: &str) -> bool {
    output(engine::docker().args([
        "image",
        "inspect",
        "-f",
        "{{index .Config.Labels \"app.agentbox.owner\"}}",
        name,
    ]))
    .is_ok_and(|s| s == "local-v1")
}
fn previous() -> Result<String> {
    let id = image_id(PREVIOUS)?;
    if fs::read_to_string(root().join("previous-image"))? != id {
        return Err("上次记录的镜像和回退标签不一致".into());
    }
    Ok(id)
}
fn target_free(name: &str) -> Result {
    if image_id(name).is_ok() && !marker(name) {
        let current = if engine::owned()? {
            output(engine::docker().args(["inspect", "-f", "{{.Image}}", engine::BOX]))?
        } else {
            String::new()
        };
        if image_id(name)? != current && !(name == PREVIOUS && previous().is_ok()) {
            return Err(format!("已有同名镜像 {name}，无法确认归属。没有覆盖它。").into());
        }
    }
    Ok(())
}
pub fn build(candidate: bool) -> Result {
    engine::daemon()?;
    let name = if candidate { NEXT } else { engine::IMAGE };
    target_free(name)?;
    if !candidate && engine::owned()? {
        return Err(
            "已有工作舱，请使用 build --candidate 暂存新版，再用 upgrade --apply 切换。".into(),
        );
    }
    engine::build_as(name)
}
fn tag(from: &str, to: &str) -> Result {
    run(engine::docker().args(["image", "tag", from, to]))
}
fn activate(id: &str) -> Result {
    tag(id, engine::IMAGE)?;
    run(engine::compose(&cfg()?)?.args(["up", "-d", "--no-build", "--force-recreate", "studio"]))?;
    engine::up()?;
    web::open_ui(false)?;
    health::check()?;
    if web::guest("test ! -x /usr/bin/google-chrome-stable && test -f ~/.config/agentbox-chrome-v1")
        .is_ok()
    {
        web::guest(include_str!("../guest/chrome/shortcuts.sh"))?;
    }
    // Version 0.1 has its own launcher and no matching icon theme. Only pause
    // native file icons on that image. A new session restores them on upgrade.
    if web::guest(
        r#"
        if test -f ~/.config/agentbox-xfce-v1 && ! test -f /opt/agentbox/desktop/panel.xml; then
            . /etc/profile.d/agentbox.sh
            if test "$(xfconf-query -c xfce4-desktop -p /desktop-icons/style)" = 2; then
                touch ~/.config/agentbox-paused-icons &&
                xfconf-query -c xfce4-desktop -p /desktop-icons/style -s 0
            fi
        fi"#,
    )
    .is_err()
    {
        eprintln!("旧版桌面图标状态未能核对。");
    }
    Ok(())
}
pub fn change(rollback: bool, apply: bool) -> Result {
    if !apply {
        return Err("切换会关闭舱内窗口。保存工作后，追加 --apply 执行。".into());
    }
    if !engine::owned()? {
        return Err("没有需要更新的工作舱".into());
    }
    let active = output(engine::docker().args(["inspect", "-f", "{{.Image}}", engine::BOX]))?;
    let target = if rollback {
        previous()?
    } else {
        if !marker(NEXT) {
            return Err("找不到本项目的待验证镜像。请先 build --candidate。".into());
        }
        image_id(NEXT)?
    };
    if active == target {
        println!("镜像内容相同，无需切换。");
        return Ok(());
    }
    if image_id(engine::IMAGE)? != active {
        return Err("当前镜像标签和工作舱不一致，请核对后再切换。".into());
    }
    target_free(PREVIOUS)?;
    cfg()?;
    if root().join("run/request.json").exists() || root().join("run/busy").exists() {
        return Err("仍有待处理的本机任务。请结束任务再更新。".into());
    }
    web::close_ui()?;
    tag(&active, PREVIOUS)?;
    atomic(&root().join("previous-image"), active.as_bytes())?;
    if let Err(e) = activate(&target) {
        eprintln!("新版验证失败，正在恢复之前的镜像。");
        web::close_ui()?;
        if let Err(err) = activate(&active) {
            return Err(format!("镜像已尝试回退，请核对通道和数据卷。{err}").into());
        }
        return Err(format!("已恢复先前的工作舱。{e}").into());
    }
    println!("镜像已切换，项目目录与用户卷保持不变。使用 open 打开工作舱。");
    Ok(())
}
pub fn install_image() -> Result {
    engine::daemon()?;
    if engine::owned()? {
        println!("复用已有的 AgentBox 工作舱，不覆盖正在运行的镜像。");
        return Ok(());
    }
    if marker(engine::IMAGE) {
        println!("本机已有 AgentBox 镜像。");
        return Ok(());
    }
    build(false)
}
pub fn remove(apply: bool) -> Result {
    if !apply {
        return Err("保存工作后加 --apply。保留两个数据卷、镜像、Mac 配置及全部共享目录。".into());
    }
    if !engine::owned()? {
        return Err("未找到本项目的容器".into());
    }
    if root().join("run/busy").exists() {
        return Err("仍有本机任务在运行".into());
    }
    web::close_ui()?;
    engine::stop()?;
    if engine::owned()? {
        run(engine::docker().args(["rm", engine::BOX]))?
    }
    println!("已移除工作舱容器。用户卷、工作区与 SSH 配置均保留，可以再次启动。");
    Ok(())
}
