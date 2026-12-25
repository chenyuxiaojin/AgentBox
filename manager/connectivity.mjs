// Only the test destination can change. Both protocols must use the explicit
// mixed port. Discard all response bodies and ignore user curl/proxy settings.
const targets = [
  ["https://www.gstatic.com/generate_204", "204"],
  ["https://www.cloudflare.com/cdn-cgi/trace", "200"]
];
export async function verifyMixedPort(address, curl) {
  await Promise.all(["http", "socks5h"].map(async protocol => {
    for (const [url, expected] of targets) {
      try {
        const status = await curl([
          "-q", "--silent", "--fail", "--connect-timeout", "6", "--max-time", "11",
          "--retry", "1", "--retry-delay", "1", "--retry-all-errors",
          "--noproxy", "", "--proxy", protocol + "://" + address,
          "--output", process.platform === "win32" ? "NUL" : "/dev/null",
          "--write-out", "%{http_code}", url,
        ]);
        if (status === expected) return;
      } catch (err) {
        if (err.code === "ENOENT") throw Error("系统缺少 curl，请先安装 curl。");
      }
    }
    const label = protocol === "http" ? "HTTP" : "SOCKS5";
    throw Error(label + " 检测失败，请确认代理已开启，混合端口可以访问外网。");
  }));
}
