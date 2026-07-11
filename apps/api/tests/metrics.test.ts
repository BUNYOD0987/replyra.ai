import { expect, test, beforeAll, afterAll } from "bun:test";
import { pctDelta } from "../src/services/metrics";
import {
  testEmail,
  register,
  cookieValue,
  cleanupByEmail,
  API_URL,
} from "./helpers";

let email: string;
let cookie: string;

beforeAll(async () => {
  email = testEmail();
  const reg = await register(email);
  cookie = cookieValue(reg.cookie);
});

afterAll(async () => {
  await cleanupByEmail(email);
});

test("pctDelta computes rounded percent change", () => {
  expect(pctDelta(120, 100)).toBe(20);
  expect(pctDelta(80, 100)).toBe(-20);
});

test("pctDelta returns 0 when previous is 0 (no divide-by-zero)", () => {
  expect(pctDelta(50, 0)).toBe(0);
});

test("GET /metrics/overview requires auth", async () => {
  const res = await fetch(`${API_URL}/metrics/overview`);
  expect(res.status).toBe(401);
});

test("GET /metrics/overview returns the overview shape for a fresh workspace", async () => {
  const res = await fetch(`${API_URL}/metrics/overview`, {
    headers: { cookie },
  });
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(data.kpis.chats).toBe(0);
  expect(data.kpis.activeAgents).toBe(0);
  expect(data.kpis.contacts).toBe(0);
  expect(Array.isArray(data.trend)).toBe(true);
  expect(data.trend.length).toBe(30);
  expect(Array.isArray(data.activity)).toBe(true);
});

test("GET /metrics/overview includes channels and recentConversations", async () => {
  const res = await fetch(`${API_URL}/metrics/overview`, {
    headers: { cookie },
  });
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(Array.isArray(data.channels)).toBe(true);
  expect(Array.isArray(data.recentConversations)).toBe(true);
  expect(data.trend.length).toBe(30);
});

test("GET /metrics/trend returns zero-filled series for requested window", async () => {
  const res = await fetch(`${API_URL}/metrics/trend?days=7`, {
    headers: { cookie },
  });
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(data.trend.length).toBe(7);
});

test("GET /metrics/trend clamps invalid days to 30", async () => {
  const res = await fetch(`${API_URL}/metrics/trend?days=9999`, {
    headers: { cookie },
  });
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(data.trend.length).toBe(30);
});

test("GET /metrics/trend requires auth", async () => {
  const res = await fetch(`${API_URL}/metrics/trend`);
  expect(res.status).toBe(401);
});
