FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS desktop
SHELL ["/bin/bash","-euo","pipefail","-c"]
COPY guest/packages.sh /tmp/packages.sh
COPY guest/install-debs /usr/local/bin/install-debs
RUN --mount=type=cache,id=agentbox_debs_arm64_v1,target=/var/cache/agentbox-debs,sharing=locked \
    chmod 755 /usr/local/bin/install-debs && bash /tmp/packages.sh && rm /tmp/packages.sh && \
    rm -f /etc/ssh/ssh_host_*
RUN useradd --create-home --uid 1000 --shell /bin/bash maker && \
    passwd -d maker && install -d -m 0755 /run/sshd /etc/agentbox /opt/agentbox && \
    mkdir -p /work /inbox && chown maker:maker /work && \
    touch /var/lib/agentbox-base
COPY guest/apps.sh /tmp/agentbox-apps.sh
RUN --mount=type=cache,id=agentbox_debs_arm64_v1,target=/var/cache/agentbox-debs,sharing=locked \
    --mount=type=cache,id=agentbox_npm_arm64_v1,target=/var/cache/agentbox-npm,uid=1000,gid=1000,sharing=locked \
    bash /tmp/agentbox-apps.sh && rm /tmp/agentbox-apps.sh /usr/local/bin/install-debs && \
    rm -rf /var/lib/apt/lists/* /root/.gnupg /home/maker/.npm && \
    mv /home/maker/.local /opt/agentbox/tools && \
    ln -sf /opt/agentbox/tools/bin/claude /usr/local/bin/claude && \
    ln -sf /opt/agentbox/tools/bin/codex /usr/local/bin/codex && chown -R root:root /opt/agentbox/tools
COPY guest/sshd.conf /etc/agentbox/sshd.conf
COPY guest/start guest/session guest/launch guest/ab-mac guest/inspect guest/clip guest/isolated /usr/local/bin/
COPY guest/desktop/ /opt/agentbox/desktop/
RUN chmod 755 /usr/local/bin/{start,session,launch,ab-mac,inspect,clip,isolated} && \
    node /opt/agentbox/desktop/frames.mjs && \
    node /opt/agentbox/desktop/landscape.mjs | rsvg-convert -w 4480 -o /opt/agentbox/desktop/summit.png
RUN test -s /usr/share/locale/zh_CN/LC_MESSAGES/xfce4-terminal.mo && \
    test -s /opt/agentbox/desktop/summit.png && test -x /usr/local/bin/claude && \
    test -x /usr/local/bin/codex && test -x /usr/bin/claude-desktop && \
    test -z "$(ls /etc/ssh/ssh_host_* 2>/dev/null || true)"
LABEL app.agentbox.owner="local-v1"
ENV LANG=zh_CN.UTF-8 LC_ALL=zh_CN.UTF-8 DISPLAY=:1
ENTRYPOINT ["/usr/local/bin/start"]
