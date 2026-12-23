//! On-demand comparisons. Do not send credentials, cookies or arbitrary URLs.
use super::*;

const TARGETS: [(&str, &str); 4] = [
    ("基础网络", "https://deb.debian.org/debian/"),
    ("Claude 网页", "https://claude.ai/"),
    ("Anthropic API", "https://api.anthropic.com/"),
    ("ChatGPT 网页", "https://chatgpt.com/"),
];

fn result(raw: &str) -> Value {
    let mut fields = raw.split_ascii_whitespace();
    let status = fields
        .next()
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(0);
    let proxy = fields
        .next()
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(0);
    let ms = fields
        .next()
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|n| n.is_finite() && *n >= 0.0)
        .map(|n| (n * 1000.).round() as u64);
    let code = fields
        .next()
        .and_then(|s| s.parse::<i32>().ok())
        .unwrap_or(-1);
    let responded = (100..=599).contains(&status);
    let msg = match (responded, proxy, code) {
        (true, _, _) => format!("HTTP {status}"),
        (_, 400..=599, _) => format!("代理返回 {proxy}"),
        (_, _, 7) => "端口无法连接".into(),
        (_, _, 28) => "请求超时".into(),
        (_, _, 35 | 51 | 60) => "TLS 验证失败".into(),
        (_, _, -1) => "通道未连接".into(),
        (_, _, n) => format!("连接中断 ({n})"),
    };
    json!({"message":msg,"response":responded,"status":status,"ms":ms})
}
fn request(port: u16, url: &str, inside: bool) -> Value {
    let script = format!(
        "/usr/bin/curl -q --silent --proxy http://127.0.0.1:{port} --noproxy '' --proto '=https' \
        --head --connect-timeout 6 --max-time 12 --output /dev/null --write-out \
        '%{{http_code}} %{{http_connect}} %{{time_total}} ' '{url}'; printf '%s' \"$?\""
    );
    let raw = if inside {
        web::guest(&script)
    } else {
        output(Command::new("/bin/sh").env_clear().args(["-c", &script]))
    };
    result(&raw.unwrap_or_default())
}
fn note(left: &Value, right: &Value) -> &'static str {
    match (left["response"].as_bool(), right["response"].as_bool()) {
        (Some(false), Some(false)) => "两边都没收到网站响应，检查指定端口、上游和网站状态。",
        (Some(true), Some(false)) => "只有 Mac 收到响应，先重连本舱 SSH，再复测。",
        (Some(false), Some(true)) => "本舱已收到响应，Mac 探测未完成，建议复测。",
        _ if left["status"] != right["status"] => "两边都收到响应，状态码不同。",
        _ if right["status"] == 429 => "网站当前限制请求频率。",
        _ if matches!(right["status"].as_u64(), Some(401 | 403)) => {
            "网站有响应，但未放行这次匿名检查。"
        }
        _ if right["status"].as_u64().unwrap_or(0) >= 400 => "网络已连通，网站对测试地址返回错误。",
        _ => "两边均收到网站响应。",
    }
}
pub fn compare() -> Result<Value> {
    let port = parse_port(&cfg()?["proxy"].to_string())?;
    let mut rows = Vec::new();
    for chunk in TARGETS.chunks(2) {
        thread::scope(|scope| {
            let pending: Vec<_> = chunk
                .iter()
                .map(|&(name, url)| {
                    (
                        name,
                        url,
                        scope.spawn(move || request(port, url, false)),
                        scope.spawn(move || request(LOCAL_PROXY, url, true)),
                    )
                })
                .collect();
            for (name, url, left, right) in pending {
                let a = left.join().unwrap_or_else(|_| result(""));
                let b = right.join().unwrap_or_else(|_| result(""));
                rows.push(json!({"name":name,"url":url,"mac":a,"guest":b,"note":note(&a,&b)}));
            }
        });
    }
    Ok(json!(rows))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn distinguishes_endpoint_response_from_proxy_error() {
        let denied = result("403 200 0.093 0");
        let gateway = result("000 502 2.93 56");
        assert_eq!(denied["response"], true);
        assert_eq!(denied["ms"], 93);
        assert_eq!(gateway["response"], false);
        assert_eq!(gateway["message"], "代理返回 502");
        assert!(note(&denied, &gateway).contains("SSH"));
        assert!(note(&denied, &denied).contains("匿名"));
    }
    #[test]
    fn timeout_and_closed_link_are_separate() {
        assert_eq!(result("000 000 12.002 28")["message"], "请求超时");
        assert_eq!(result("")["message"], "通道未连接");
    }
}
