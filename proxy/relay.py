"""Fixed TCP/Unix socket relays for the two sides of an isolated desktop.

The local side owns the desktop's loopback-only namespace. The edge and
optional hostrun each have their own network namespace and fixed destination.
The desktop cannot access the edge socket volume. The separate hostrun socket
is available only for explicitly paired instances.
"""

import asyncio
import contextlib
import ipaddress
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys


UI_SOCKET = Path("/wire/screen.sock")
PROXY_SOCKET = Path("/wire/upstream.sock")
SSH_SOCKET = Path("/wire/mac.sock")
READY = Path("/run/ready")
LOCAL_PROXY_PORT = 15481
UI_PORT = 3000


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def endpoint():
    # Accept only the pinned SOCKS5 endpoint on this Docker host.
    target = os.environ.get("TARGET", "")
    require(re.fullmatch(r"127\.0\.0\.1:[1-9][0-9]{0,4}", target), "Invalid proxy pin")
    port = int(target.split(":")[1])
    require(1 <= port <= 65535, "Invalid proxy port")
    config = json.loads(Path("/etc/agentbox/upstream.json").read_text())
    upstream, = config["outbounds"]
    require(upstream["type"] == "socks" and str(upstream.get("version", "5")) == "5"
            and upstream["server"] == "host.docker.internal"
            and upstream["server_port"] == port
            and config["route"]["final"] == upstream["tag"]
            and os.environ.get("BUILD_ENDPOINT") == f"http://host.docker.internal:{port}",
            "Proxy pin and instance configuration do not match")
    return docker_host(), port


def docker_host():
    hosts = set()
    for line in Path("/etc/hosts").read_text().splitlines():
        fields = line.split("#", 1)[0].split()
        if "host.docker.internal" in fields[1:]:
            addr = ipaddress.ip_address(fields[0])
            if addr.version == 4:
                hosts.add(addr)
    require(len(hosts) == 1, "Expected one IPv4 Docker host-gateway mapping")
    host = hosts.pop()
    require(host.is_private and not host.is_loopback and not host.is_unspecified,
            "Expected a local Docker host-gateway address")
    return str(host)


def lock_edge(side):
    require(Path("/.dockerenv").is_file() and Path("/sys/class/net/eth0").exists(),
            "The edge must run in the dedicated Docker namespace")
    require(side in ("edge", "hostrun"), "Unknown relay role")
    ssh = side == "hostrun"
    host, port = (docker_host(), 22) if ssh else endpoint()

    # Install the default deny policies BEFORE opening listeners. This
    # namespace is private to the edge. Never touch Docker's NAT rules.
    def rule(tool, *args):
        subprocess.run([f"/usr/sbin/{tool}", "-w", "3", *args], check=True)

    for family in ("ip6tables", "iptables"):
        rule(family, "-P", "OUTPUT", "DROP")
        rule(family, "-F", "OUTPUT")
        rule(family, "-P", "FORWARD", "DROP")
    if not ssh:
        rule("iptables", "-A", "OUTPUT", "-o", "eth0", "-p", "tcp", "--sport", str(UI_PORT),
             "-m", "conntrack", "--ctstate", "ESTABLISHED", "--ctdir", "REPLY", "-j", "ACCEPT")
    rule("iptables", "-A", "OUTPUT", "-o", "eth0", "-p", "tcp", "-d", host,
         "--dport", str(port), "-j", "ACCEPT")
    # Drop bootstrap capabilities irreversibly before accepting connections.
    identity = ["--reuid=1000", "--regid=1000", "--clear-groups"] if ssh else []
    os.execv("/usr/bin/setpriv", [
        "setpriv", *identity, "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all",
        "--no-new-privs", sys.executable, "-I", "-B", "-S", __file__, "serve-" + side,
    ])


async def copy_stream(reader, writer):
    while data := await reader.read(65536):
        writer.write(data)
        await writer.drain()
    if writer.can_write_eof():
        writer.write_eof()


def forward_to(destination):
    async def accepted(reader, writer):
        remote = None
        try:
            # A stopped gateway must also close the loopback SOCKS entrance.
            if destination == PROXY_SOCKET and not Path("/sys/class/net/tun0").exists():
                return
            async with asyncio.timeout(12):
                if isinstance(destination, Path):
                    incoming, remote = await asyncio.open_unix_connection(destination)
                else:
                    incoming, remote = await asyncio.open_connection(*destination)
            try:
                async with asyncio.TaskGroup() as tasks:
                    tasks.create_task(copy_stream(reader, remote))
                    tasks.create_task(copy_stream(incoming, writer))
            except* OSError:
                pass  # A disconnected peer cancels the other copy task too.
        except OSError:
            pass  # Unavailable destination: close, never try another network.
        finally:
            for stream in (writer, remote):
                if stream is not None:
                    stream.close()
                    with contextlib.suppress(OSError):
                        async with asyncio.timeout(2):
                            await stream.wait_closed()
    return accepted


async def serve(side):
    status = Path("/proc/self/status").read_text()
    require(re.search(r"^CapBnd:\s+0+$", status, re.M)
            and re.search(r"^NoNewPrivs:\s+1$", status, re.M),
            "Relay still has capabilities")
    if side == "local":
        require(not Path("/sys/class/net/eth0").exists(), "Unexpected desktop network")
        unix, target = UI_SOCKET, ("127.0.0.1", UI_PORT)
        bind, peer = ("127.0.0.1", LOCAL_PROXY_PORT), PROXY_SOCKET
    elif side == "serve-hostrun":
        require(os.getuid() == 1000 and Path("/wire").stat().st_uid == 1000,
                "Expected a private socket directory owned by the desktop user")
        unix, target = SSH_SOCKET, (docker_host(), 22)
    else:
        require(side == "serve-edge", "Unknown relay role")
        unix, target = PROXY_SOCKET, endpoint()
        bind, peer = ("0.0.0.0", UI_PORT), UI_SOCKET
    os.umask(0o077)
    if os.path.lexists(unix):
        require(stat.S_ISSOCK(unix.lstat().st_mode), "Unexpected object in socket volume")
        unix.unlink()
    link = await asyncio.start_unix_server(forward_to(target), path=unix)
    async with link:
        if side == "serve-hostrun":
            READY.touch()
            await link.serve_forever()
            return
        tcp = await asyncio.start_server(forward_to(peer), *bind)
        async with tcp:
            READY.touch()
            print(f"{side} ready", flush=True)
            await asyncio.gather(link.serve_forever(), tcp.serve_forever())


if __name__ == "__main__":
    if sys.argv[1] in ("edge", "hostrun"):
        lock_edge(sys.argv[1])
    asyncio.run(serve(sys.argv[1]))
