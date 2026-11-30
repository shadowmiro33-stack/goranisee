// 런타임 공용 로직 (Vercel api/*.js 와 Netlify netlify/functions/*.js 가 함께 사용)
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

// 런타임 환경변수: Cloudflare Workers 는 바인딩(env)을 setRuntimeEnv 로 넘기고, Netlify/Vercel 은 process.env 를 씁니다.
let RUNTIME_ENV = null;
export function setRuntimeEnv(obj) { RUNTIME_ENV = obj || null; }
export function getEnv(name) {
  const v = (RUNTIME_ENV && RUNTIME_ENV[name]) ?? (typeof process !== "undefined" && process.env ? process.env[name] : undefined);
  return typeof v === "string" ? v : (v == null ? undefined : String(v));
}
const env = () => ({
  SUPABASE_URL: getEnv("SUPABASE_URL"),
  SUPABASE_SERVICE_KEY: getEnv("SUPABASE_SERVICE_KEY"),
  ADMIN_PASSWORD: getEnv("ADMIN_PASSWORD"),
});

export function db() {
  let { SUPABASE_URL, SUPABASE_SERVICE_KEY } = env();
  // https://xxx.supabase.co/rest/v1/ 처럼 붙여넣어도 동작하도록 정리
  if (SUPABASE_URL) { const m = SUPABASE_URL.trim().match(/^(https:\/\/[a-z0-9-]+\.supabase\.co)/i); if (m) SUPABASE_URL = m[1]; }
  if (SUPABASE_SERVICE_KEY) SUPABASE_SERVICE_KEY = SUPABASE_SERVICE_KEY.trim();
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) throw new Error("호스팅 환경변수 " + [!SUPABASE_URL && "SUPABASE_URL", !SUPABASE_SERVICE_KEY && "SUPABASE_SERVICE_KEY"].filter(Boolean).join(", ") + " 이(가) 없습니다. 추가 후 재배포하세요.");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE_URL)) throw new Error("SUPABASE_URL 형식이 이상합니다 (예: https://abcd.supabase.co). 현재: " + SUPABASE_URL);
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
}

export function sessionToken() {
  const { ADMIN_PASSWORD } = env();
  if (!ADMIN_PASSWORD) throw new Error("ADMIN_PASSWORD 환경변수가 없습니다.");
  return crypto.createHmac("sha256", ADMIN_PASSWORD).update("funnel-admin-session").digest("hex");
}
function safeEq(a, b) {
  const A = Buffer.from(String(a || "")), B = Buffer.from(String(b || ""));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}
export function checkPassword(pw) {
  const { ADMIN_PASSWORD } = env();
  return !!ADMIN_PASSWORD && safeEq(pw, ADMIN_PASSWORD);
}
// headers: { authorization, cookie } 소문자 키
export function isAuthed(headers) {
  const auth = headers.authorization || "";
  if (auth.startsWith("Bearer ")) { const t = auth.slice(7).trim(); if (checkPassword(t) || (/^[a-f0-9]+$/.test(t) && safeEq(t, sessionToken()))) return true; }
  const m = (headers.cookie || "").match(/(?:^|;\s*)fc_session=([a-f0-9]+)/);
  return !!m && safeEq(m[1], sessionToken());
}
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};
export const loginCookie = () => `fc_session=${sessionToken()}; Path=/; Max-Age=${60 * 60 * 24 * 30}; HttpOnly; Secure; SameSite=Lax`;
export const logoutCookie = () => "fc_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax";

function friendly(err) {
  const m = (err && (err.message || err.details || JSON.stringify(err))) || "알 수 없는 오류";
  if (/relation .*captures.* does not exist|PGRST205|Could not find the table/i.test(m)) return "Supabase에 captures 테이블이 없습니다. SQL Editor에서 schema.sql을 실행하세요. (" + m + ")";
  if (/Invalid API key|JWT|apikey/i.test(m)) return "SUPABASE_SERVICE_KEY가 올바르지 않습니다. Project Settings → API 의 service_role 키인지 확인하세요. (" + m + ")";
  if (/row-level security|RLS|permission denied/i.test(m)) return "권한 오류: anon 키를 넣은 것 같습니다. service_role 키로 바꾸세요. (" + m + ")";
  if (/fetch failed|ENOTFOUND|getaddrinfo/i.test(m)) return "Supabase 주소에 연결할 수 없습니다. SUPABASE_URL을 확인하세요. (" + m + ")";
  return m;
}
const LIST_COLS = "id, competitor, stage, device, note, url, title, captured_at, created_at, data";

// 각 함수는 { status, body } 를 돌려줍니다.
// 여러 행을 한 번에 저장 (워커의 요청당 외부 호출 한도를 아끼기 위해 배치)
export async function ingestRows(list) {
  const rows = (list || []).filter((b) => b && b.competitor && b.stage).map((b) => { const { screenshot, id, competitor, stage, device, note, url, title, capturedAt, ...data } = b; return { id: id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6), competitor: String(competitor).trim().slice(0, 80), stage: String(stage).slice(0, 40), device: device || null, note: note || null, url: url || null, title: title || null, captured_at: capturedAt || new Date().toISOString(), data, screenshot: null }; });
  if (!rows.length) return { status: 200, body: { ok: true, n: 0 } };
  const { error } = await db().from("captures").upsert(rows, { onConflict: "id" });
  if (error) throw new Error(friendly(error));
  return { status: 200, body: { ok: true, n: rows.length } };
}
export async function listCaptures() {
  // DOM 스냅샷 행(data.type="dom", 수 MB)은 목록에서 제외 — 렌더 워크플로우가 id로 직접 조회
  const { data, error } = await db().from("captures").select(LIST_COLS).or("data->>type.is.null,data->>type.neq.dom").order("captured_at", { ascending: false }).limit(2000);
  if (error) throw new Error(friendly(error));
  return { status: 200, body: data };
}
export async function getCapture(id) {
  const { data, error } = await db().from("captures").select("*").eq("id", id).single();
  if (error) return { status: 404, body: { error: "없는 캡처입니다." } };
  return { status: 200, body: data };
}
export async function ingest(b) {
  b = b || {};
  if (!b.competitor || !b.stage) return { status: 400, body: { error: "competitor, stage는 필수입니다." } };
  const { screenshot, id, competitor, stage, device, note, url, title, capturedAt, ...data } = b;
  const row = {
    id: id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    competitor: String(competitor).trim().slice(0, 80),
    stage: String(stage).slice(0, 40),
    device: device || null,
    note: note || null,
    url: url || null,
    title: title || null,
    captured_at: capturedAt || new Date().toISOString(),
    data,
    screenshot: typeof screenshot === "string" && screenshot.startsWith("data:image/") ? screenshot : null,
  };
  const { error } = await db().from("captures").upsert(row, { onConflict: "id" });
  if (error) throw new Error(friendly(error));
  return { status: 200, body: { ok: true, id: row.id } };
}
export async function deleteCaptures({ id, competitor, auto, device }) {
  let q = db().from("captures").delete();
  if (id) q = q.eq("id", id);
  else if (competitor) q = q.eq("competitor", competitor);
  else if (auto) q = q.like("id", "auto-%");            // 스케줄 자동 수집 전체
  else if (device) q = q.eq("device", device);           // 특정 화면(예: 데스크톱) 전체
  else return { status: 400, body: { error: "id, competitor, auto, device 중 하나가 필요합니다." } };
  const { error } = await q;
  if (error) throw error;
  return { status: 200, body: { ok: true } };
}

// 메서드/쿼리/본문을 받아 라우팅. 인증은 호출자가 확인.
export async function capturesRoute(method, query, body) {
  if (method === "GET") return query.id ? getCapture(query.id) : listCaptures();
  if (method === "POST") return ingest(body);
  if (method === "DELETE") return deleteCaptures(query);
  return { status: 405, body: { error: "지원하지 않는 메서드" } };
}
