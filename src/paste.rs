//! PNG clipboard relay. Only accept bounded PNG payloads, never create a shared file.
use super::*;
use axum::{body::Bytes, http::HeaderMap, Json};
pub const LIMIT: usize = 12 * 1024 * 1024;

fn supported(png: &[u8]) -> bool {
    if !(45..=LIMIT).contains(&png.len())
        || !png.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR")
        || !png.ends_with(b"\0\0\0\0IEND\xaeB\x60\x82")
    {
        return false;
    }
    let width = u32::from_be_bytes(png[16..20].try_into().unwrap());
    let height = u32::from_be_bytes(png[20..24].try_into().unwrap());
    (1..=16384).contains(&width)
        && (1..=16384).contains(&height)
        && width as u64 * height as u64 <= 48_000_000
}
fn send(png: Bytes) -> Result<Value> {
    if !supported(&png) {
        return Err("请粘贴不超过 12 MiB、4800 万像素的 PNG 截图".into());
    }
    let mut child = link::command()
        .args(["-T", GUEST, "timeout 12 /usr/local/bin/clip png"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let wrote = child.stdin.take().ok_or("剪贴板未就绪")?.write_all(&png);
    let output = child.wait_with_output()?;
    if !output.status.success() || wrote.is_err() {
        return Err("未能粘贴，请选中舱内目标窗口重试".into());
    }
    Ok(json!({"terminal":output.stdout==b"terminal"}))
}
pub async fn receive(headers: HeaderMap, png: Bytes) -> Json<Value> {
    if headers.get("content-type").and_then(|v| v.to_str().ok()) != Some("image/png") {
        return web::reply(Err("只接受 PNG 截图".into()));
    }
    web::reply(
        tokio::task::spawn_blocking(move || send(png))
            .await
            .unwrap_or_else(|_| Err("图像未送达".into())),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_non_png_and_absurd_dimensions() {
        assert!(!supported(b"this isn't an image"));
        let mut png = vec![0u8; 50];
        png[..16].copy_from_slice(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR");
        png[38..].copy_from_slice(b"\0\0\0\0IEND\xaeB\x60\x82");
        assert!(!supported(&png));
        png[16..20].copy_from_slice(&16000u32.to_be_bytes());
        png[20..24].copy_from_slice(&16000u32.to_be_bytes());
        assert!(!supported(&png));
    }
}
