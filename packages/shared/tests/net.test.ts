import { expect, test } from "bun:test";
import { assertPublicUrl, isPrivateIp } from "../src/net";

test("isPrivateIp blocks loopback/RFC1918/link-local", () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "0.0.0.0", "::1"]) {
    expect(isPrivateIp(ip)).toBe(true);
  }
});

test("isPrivateIp allows public IPs", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34"]) {
    expect(isPrivateIp(ip)).toBe(false);
  }
});

test("assertPublicUrl rejects non-http protocols", async () => {
  await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow();
  await expect(assertPublicUrl("ftp://example.com")).rejects.toThrow();
});

test("assertPublicUrl rejects loopback + metadata IP literals", async () => {
  await expect(assertPublicUrl("http://127.0.0.1/")).rejects.toThrow("blocked_host");
  await expect(assertPublicUrl("http://169.254.169.254/latest/meta-data/")).rejects.toThrow("blocked_host");
  await expect(assertPublicUrl("http://[::1]/")).rejects.toThrow("blocked_host");
});

test("assertPublicUrl rejects garbage", async () => {
  await expect(assertPublicUrl("not a url")).rejects.toThrow("invalid_url");
});
