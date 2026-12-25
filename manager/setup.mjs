import { install, state, verifyDesktop } from "./core.mjs";
import { installShortcut, wakeDocker } from "./desktop.mjs";
import { windowLink } from "./launch.mjs";

// The setup page only selects a port. The host decides which instance is
// being installed. No guest-controlled values enter the settings window.
export async function installMac({ name, proxy }, progress) {
  progress(0, "正在检查本机 Docker");
  await wakeDocker();
  progress(1, "正在验证混合端口");
  const { port } = await install({ name, addr: proxy }, message => {
    const step = /核验|补装/.test(message) ? 4 : /等待|首次下载/.test(message) ? 3 :
      /启动|下载|构建/.test(message) ? 2 : 1;
    progress(step, message);
  });
  if (name === "default") await installShortcut();
  const item = (await state()).items.find(x => x.name === name);
  if (!item?.ready || await verifyDesktop(name) !== port) throw Error("桌面尚未就绪，请检查原安装。");
  return { zone: item.zone, url: await windowLink("mac", name, port) };
}
