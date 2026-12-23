//! Stream directly to private local staging. Publish only complete files, never replace a name.
use super::*;
use axum::{body::Body, extract::Query, http::HeaderMap, Json};
use futures_util::StreamExt;
use std::{
    collections::HashMap,
    os::unix::fs::MetadataExt,
    sync::atomic::{AtomicBool, Ordering},
};
use tokio::io::AsyncWriteExt;

const MAX: u64 = 4 * 1024 * 1024 * 1024;
static BUSY: AtomicBool = AtomicBool::new(false);
struct Staging(PathBuf);
impl Drop for Staging {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}
struct Busy;
impl Drop for Busy {
    fn drop(&mut self) {
        BUSY.store(false, Ordering::Release)
    }
}
fn acceptable(name: &str) -> bool {
    !name.is_empty()&&name.len()<=240&&name.trim()==name&&!name.starts_with('.')&&
    !name.chars().any(|c|c.is_control()||matches!(c,'/'|'\\'|':'|'\u{200b}'..='\u{200f}'|'\u{202a}'..='\u{202e}'|'\u{2060}'..='\u{206f}'|'\u{feff}'))
}
fn free_space(path: &Path) -> Result<u64> {
    let name = std::ffi::CString::new(path.as_os_str().as_encoded_bytes())?;
    let mut stat = std::mem::MaybeUninit::<libc::statvfs>::uninit();
    if unsafe { libc::statvfs(name.as_ptr(), stat.as_mut_ptr()) } != 0 {
        return Err("无法确定卷可用空间".into());
    }
    let stat = unsafe { stat.assume_init() };
    Ok((stat.f_bavail as u128 * stat.f_frsize as u128).min(u64::MAX as u128) as u64)
}
async fn save(name: &str, headers: HeaderMap, body: Body) -> Result<Value> {
    if !acceptable(name) {
        return Err("请使用普通文件名，文件夹或隐藏文件请通过访达复制".into());
    }
    let size: u64 = headers
        .get("content-length")
        .ok_or("缺少文件长度")?
        .to_str()?
        .parse()?;
    if size > MAX {
        return Err("文件超过 4 GB，请直接用访达移动到项目目录".into());
    }
    if BUSY.swap(true, Ordering::AcqRel) {
        return Err("已有文件在传输中".into());
    }
    let _busy = Busy;
    let cfg = cfg()?;
    let work = PathBuf::from(cfg["work"].as_str().ok_or("缺少项目目录")?);
    engine::validate_paths(
        &work,
        Path::new(cfg["inbox"].as_str().ok_or("缺少素材目录")?),
    )?;
    let dst = work.join(name);
    if dst.try_exists()? {
        return Err("项目内有同名文件，已保留原文件".into());
    }
    let temp = root().join("run");
    if temp.metadata()?.dev() != work.metadata()?.dev() {
        return Err("项目目录位于另一磁盘，请使用访达复制".into());
    }
    if free_space(&temp)? < size + 512 * 1024 * 1024 {
        return Err("本机存储空间不足".into());
    }
    let stage = Staging(temp.join(format!("import-{}", web::token()?)));
    let mut file = tokio::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&stage.0)
        .await?;
    let mut stream = body.into_data_stream();
    let mut count = 0u64;
    while let Some(buf) = stream.next().await {
        let buf = buf?;
        count += buf.len() as u64;
        if count > size {
            return Err("长度超出，未保存文件".into());
        }
        file.write_all(&buf).await?;
    }
    if count != size {
        return Err("文件不完整".into());
    }
    file.sync_all().await?;
    drop(file);
    fs::hard_link(&stage.0, &dst).map_err(|_| "未能保存，检查同名文件和目录权限")?;
    Ok(json!({"name":name,"bytes":count}))
}
pub async fn receive(
    Query(args): Query<HashMap<String, String>>,
    headers: HeaderMap,
    body: Body,
) -> Json<Value> {
    web::reply(save(args.get("name").map_or("", String::as_str), headers, body).await)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn import_names() {
        for s in [
            "..",
            ".ssh",
            "/etc",
            "正常/../../etc",
            "a\\b",
            "a:b",
            "ab\ncd",
            "xy\u{202e}txt",
            "",
        ] {
            assert!(!acceptable(s))
        }
        assert!(acceptable("中文素材 01.mp4"));
    }
}
