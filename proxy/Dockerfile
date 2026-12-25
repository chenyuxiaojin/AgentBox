# Pin the multi-platform sing-box image used in the installation test.
FROM ghcr.io/sagernet/sing-box@sha256:bdb4ba8d3e1c1bd045600a68e9c87b2fb1e542b97685f7dfe477dabf3934cd01
RUN apk add --no-cache iptables ip6tables iproute2 jq
COPY sing-box.json.example /etc/sing-box/template.json
COPY start.sh /start.sh
ENTRYPOINT ["/bin/sh", "/start.sh"]
CMD []
