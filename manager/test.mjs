import test from "node:test";
import assert from "node:assert/strict";
import { address } from "./core.mjs";
test("混合代理允许本机端口和局域网地址", () => {
  assert.equal(address("7890"), "127.0.0.1:7890");
  assert.equal(address("localhost:8888"), "127.0.0.1:8888");
  for (const host of ["10.1.0.3", "192.168.1.10", "172.31.20.4"])
    assert.equal(address(host + ":1080"), host + ":1080");
});
test("拒绝无效端口、账号密码、订阅链接及公网地址", () => {
  for (const input of [
    "",
    "0",
    "65536",
    "123;ls",
    "1.1.1.1:80",
    "127.0.0.1:0",
    "user:pass@127.0.0.1:8888",
    "https://example.org/",
    "192.168.999.1:10",
    "172.32.1.1:80",
  ])
    assert.throws(() => address(input));
});
