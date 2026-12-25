import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";

// The desktop application can exit after opening the browser. The local
// settings window owns its two loopback listeners until it closes.
export function windowLink(kind, name, port) {
  if (!["mac", "portable"].includes(kind) || !Number.isInteger(port) ||
      port < 1024 || port > 65535 || !/^[a-z0-9][a-z0-9-]{0,23}$/.test(name))
    throw Error("桌面参数无效");
  return new Promise((resolve, reject) => {
    const worker = fork(fileURLToPath(new URL("./window-worker.mjs", import.meta.url)),
      [kind, name, String(port)], { detached: true, stdio: ["ignore", "ignore", "ignore", "ipc"] });
    let done = false;
    const limit = setTimeout(() => finish(), 30000);
    function finish(url) {
      if (done) return;
      done = true;
      clearTimeout(limit);
      if (worker.connected) worker.disconnect();
      worker.unref();
      if (typeof url !== "string" || !/^http:\/\/127\.0\.0\.1:\d+\/#[a-f0-9]{64}$/.test(url)) {
        worker.kill();
        reject(Error("桌面窗口未能启动。请保留原配置，检查本机 Docker 后重新打开。"));
      } else resolve(url);
    }
    worker.once("error", () => finish());
    worker.once("exit", () => finish());
    worker.once("message", finish);
  });
}
