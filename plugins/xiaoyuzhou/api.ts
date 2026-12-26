// api.ts — Xiaoyuzhou HTTP/API transport, token/QR/cookie auth management,
// SSR fallback parsers, and endpoint wrappers for moejs (erasable TS only).

declare const host: {
  config(): { baseUrl?: string; proxyUrl?: string; direct?: boolean };
  randomHex(numBytes?: number): string;
  nowMillis(): number;
  kvGet(key: string): string | undefined;
  kvSet(key: string, value: string | null | undefined): void;
  secretGet(key: string): string | undefined;
  secretSet(key: string, value: string | null | undefined): void;
  secretDelete(key: string): void;
  getCookieHeader(rawUrl: string): string;
  importCookie(rawCookie: string, targetUrl?: string): void;
  clearCookies(): void;
};

const DEFAULT_API_BASE = "https://api.xiaoyuzhoufm.com";
const DEFAULT_WEB_API_BASE = "https://web-api.xiaoyuzhoufm.com";
const DEFAULT_WEB_BASE = "https://www.xiaoyuzhoufm.com";

const MIDWAY_APP_ID = "v6worU4NnWyL";
const APP_UA = "Xiaoyuzhou/3.7.2(android 34)";
const WEB_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const KV_DEVICE_ID = "xyz_device_id";
const KV_PROFILE_CACHE = "xyz_profile_cache";
const SEC_ACCESS_TOKEN = "access_token";
const SEC_REFRESH_TOKEN = "refresh_token";

// ---------- Exported Types ----------

export interface XyzPicture {
  picUrl?: string;
  largePicUrl?: string;
  middlePicUrl?: string;
  smallPicUrl?: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  format?: string;
}

export interface XyzUser {
  uid?: string;
  nickname?: string;
  avatar?: { picture?: XyzPicture } | XyzPicture | string;
  bio?: string;
  gender?: string;
  ipLoc?: string;
  relation?: string;
}

export interface XyzPodcast {
  pid: string;
  type?: string;
  title: string;
  author?: string;
  brief?: string;
  description?: string;
  image?: XyzPicture;
  color?: { original?: string; light?: string; dark?: string };
  subscriptionCount?: number;
  subscriptionStatus?: string;
  episodeCount?: number;
  latestEpisodePubDate?: string;
  podcasters?: XyzUser[];
  status?: string;
  payType?: string;
  episodes?: XyzEpisode[];
}

export interface XyzEpisode {
  eid: string;
  pid?: string;
  type?: string;
  title: string;
  shownotes?: string;
  description?: string;
  duration?: number;
  pubDate?: string;
  image?: XyzPicture;
  podcast?: XyzPodcast;
  mediaKey?: string;
  media?: {
    id?: string;
    size?: number;
    mimeType?: string;
    source?: { mode?: string; url?: string };
  };
  enclosure?: { url?: string };
  isPrivateMedia?: boolean;
  payType?: string;
  isFinished?: boolean;
  isPicked?: boolean;
  isFavorited?: boolean;
  isLiked?: boolean;
  playCount?: number;
  clapCount?: number;
  commentCount?: number;
  favoriteCount?: number;
  status?: string;
  video?: Record<string, unknown> | null;
  labels?: Array<{ id?: string; name?: string }>;
}

export interface XyzComment {
  id: string;
  eid?: string;
  pid?: string;
  text: string;
  createdAt?: string;
  author?: XyzUser;
  authorAssociation?: string;
  ipLoc?: string;
  likeCount?: number;
  liked?: boolean;
  replyCount?: number;
  threadReplyCount?: number;
  pinned?: boolean;
  collected?: boolean;
  status?: string;
  replyToComment?: {
    id?: string;
    text?: string;
    author?: XyzUser;
  };
  replyToUser?: XyzUser;
  replies?: XyzComment[];
}

export interface XyzTopList {
  id?: string;
  category: string;
  name?: string;
  title?: string;
  subtitle?: string;
  description?: string;
  items?: Array<{
    item?: XyzEpisode;
    episode?: XyzEpisode;
    rank?: number;
    rankChange?: number;
  }>;
  publishDate?: string;
}

export interface XyzCategory {
  id: string;
  name: string;
  icon?: XyzPicture | string;
  image?: XyzPicture;
}

export interface XyzPlaybackProgress {
  eid: string;
  pid?: string;
  progress: number;
  playedAt?: string;
}

export interface XyzAuthState {
  signedIn: boolean;
  userId?: string;
  nickname?: string;
  avatar?: string;
}

export interface XyzQRCreateResult {
  id: string;
  url: string;
}

export interface XyzQRPollResult {
  status: "waiting" | "scanned" | "confirmed" | "expired" | "failed";
  message?: string;
  account?: string;
}

export interface XyzPrivateMediaResult {
  url: string;
  mimeType?: string;
}

export interface XyzVideoStreamOption {
  url: string;
  urlKind: string;
  label: string;
  quality?: string;
  mimeType?: string;
  headers?: Record<string, string>;
}

export interface XyzVideoPlaybackResult {
  url: string;
  urlKind: string;
  streams: XyzVideoStreamOption[];
  raw?: unknown;
}

export interface XyzListResult<T = any> {
  data: T[];
  loadMoreKey?: unknown;
  total?: number;
  totalCount?: number;
}

export interface XyzSuggestResult {
  data: any[];
  podcasts: XyzPodcast[];
  keywords: string[];
}

export interface XyzSearchPresetResult {
  data: any;
  text: string;
  keywords: string[];
}

export class XyzApiError extends Error {
  status: number;
  code: number;
  needLogin: boolean;

  constructor(status: number, code: number, message: string, needLogin: boolean) {
    super(message);
    this.status = status;
    this.code = code;
    this.needLogin = needLogin;
  }
}

// ---------- Origin Routing & BaseURL Override ----------

function configuredBaseUrl(): string {
  return (host.config().baseUrl || "").trim().replace(/\/+$/, "");
}

function isBaseOverridden(): boolean {
  const base = configuredBaseUrl();
  return base !== "" && base.toLowerCase() !== DEFAULT_API_BASE;
}

function getApiBase(): string {
  return isBaseOverridden() ? configuredBaseUrl() : DEFAULT_API_BASE;
}

function getWebApiBase(): string {
  return isBaseOverridden() ? configuredBaseUrl() : DEFAULT_WEB_API_BASE;
}

function getWebBase(): string {
  return isBaseOverridden() ? configuredBaseUrl() : DEFAULT_WEB_BASE;
}

// ---------- Utility Helpers ----------

function pad2(n: number): string {
  const v = Math.max(0, Math.trunc(n));
  return v < 10 ? "0" + String(v) : String(v);
}

function safeJsonParse<T>(raw: string): T | null {
  if (!raw || !raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function formatLocalTimeIso(): string {
  const ms = host.nowMillis();
  const shanghai = new Date(ms + 8 * 60 * 60 * 1000);
  const y = shanghai.getUTCFullYear();
  const mo = pad2(shanghai.getUTCMonth() + 1);
  const d = pad2(shanghai.getUTCDate());
  const h = pad2(shanghai.getUTCHours());
  const mi = pad2(shanghai.getUTCMinutes());
  const s = pad2(shanghai.getUTCSeconds());
  return `${y}-${mo}-${d}T${h}:${mi}:${s}+08:00`;
}

function getDeviceId(): string {
  const existing = (host.kvGet(KV_DEVICE_ID) || "").trim();
  if (existing) return existing;
  const hex = (host.randomHex(16) || "").toLowerCase();
  let uuid: string;
  if (hex.length >= 32) {
    const variantNibbles = ["8", "9", "a", "b"];
    const nibble = variantNibbles[parseInt(hex.slice(16, 17), 16) % 4] || "8";
    uuid =
      hex.slice(0, 8) +
      "-" +
      hex.slice(8, 12) +
      "-4" +
      hex.slice(13, 16) +
      "-" +
      nibble +
      hex.slice(17, 20) +
      "-" +
      hex.slice(20, 32);
  } else {
    uuid = "550e8400-e29b-41d4-a716-446655440000";
  }
  host.kvSet(KV_DEVICE_ID, uuid);
  return uuid;
}

function normalizeLoadMoreKey(key: unknown): unknown {
  if (key === undefined || key === null) return undefined;
  if (typeof key === "string") {
    const trimmed = key.trim();
    if (!trimmed) return undefined;
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      const parsed = safeJsonParse<Record<string, unknown>>(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed;
      }
    }
    return trimmed;
  }
  return key;
}

function extractErrorMessage(parsed: any, status: number): string {
  if (parsed && typeof parsed === "object") {
    const msg = String(
      parsed.toast ||
        parsed.message ||
        parsed.error?.message ||
        parsed.error ||
        "",
    ).trim();
    if (msg) return msg;
  }
  if (status === 401) {
    return "小宇宙登录已失效，请重新扫码登录或导入 Cookie";
  }
  return `小宇宙请求失败 (HTTP ${status})`;
}

// ---------- Cookie & Secret Token Management ----------

function parseCookieValue(header: string, name: string): string {
  if (!header) return "";
  const target = name.toLowerCase();
  const parts = header.split(";");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim().toLowerCase();
    if (k === target) {
      let v = part.slice(eq + 1).trim();
      if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
        v = v.slice(1, -1);
      }
      return v;
    }
  }
  return "";
}

function safeCookieHeader(targetUrl: string): string {
  try {
    return (host.getCookieHeader(targetUrl) || "").trim();
  } catch {
    return "";
  }
}

function readTokensFromCookies(): { access: string; refresh: string } {
  const urls = [
    getApiBase(),
    getWebApiBase(),
    getWebBase(),
    DEFAULT_API_BASE,
    DEFAULT_WEB_API_BASE,
    DEFAULT_WEB_BASE,
    "https://xiaoyuzhoufm.com",
  ];
  const seen = new Set<string>();
  let access = "";
  let refresh = "";
  for (let i = 0; i < urls.length; i++) {
    const u = urls[i];
    if (!u || seen.has(u)) continue;
    seen.add(u);
    const hdr = safeCookieHeader(u);
    if (!hdr) continue;
    if (!access) {
      access = parseCookieValue(hdr, "x-jike-access-token");
    }
    if (!refresh) {
      refresh = parseCookieValue(hdr, "x-jike-refresh-token");
    }
    if (access && refresh) break;
  }
  return { access, refresh };
}

function adoptTokensFromCookiesIfMissing(): { access: string; refresh: string } {
  let access = (host.secretGet(SEC_ACCESS_TOKEN) || "").trim();
  let refresh = (host.secretGet(SEC_REFRESH_TOKEN) || "").trim();
  if (!access || !refresh) {
    const fromCookies = readTokensFromCookies();
    if (!access && fromCookies.access) {
      access = fromCookies.access;
      host.secretSet(SEC_ACCESS_TOKEN, access);
    }
    if (!refresh && fromCookies.refresh) {
      refresh = fromCookies.refresh;
      host.secretSet(SEC_REFRESH_TOKEN, refresh);
    }
  }
  return { access, refresh };
}

function getAccessToken(): string {
  return adoptTokensFromCookiesIfMissing().access;
}

function getRefreshToken(): string {
  return adoptTokensFromCookiesIfMissing().refresh;
}

export function hasCredentials(): boolean {
  const { access, refresh } = adoptTokensFromCookiesIfMissing();
  return Boolean(access || refresh);
}

function captureTokensFromHeaders(headers: Headers): { access: string; refresh: string } {
  const access = (headers.get("x-jike-access-token") || "").trim();
  const refresh = (headers.get("x-jike-refresh-token") || "").trim();
  if (access) {
    host.secretSet(SEC_ACCESS_TOKEN, access);
  }
  if (refresh) {
    host.secretSet(SEC_REFRESH_TOKEN, refresh);
  }
  return { access, refresh };
}

function captureTokensFromBody(parsed: any): { access: string; refresh: string } {
  let access = "";
  let refresh = "";
  if (parsed && typeof parsed === "object") {
    const candidates = [parsed, parsed.data];
    for (let i = 0; i < candidates.length; i++) {
      const obj = candidates[i];
      if (!obj || typeof obj !== "object") continue;
      if (!access) {
        const a = String(
          obj["x-jike-access-token"] || obj.accessToken || obj.access_token || "",
        ).trim();
        if (a) access = a;
      }
      if (!refresh) {
        const r = String(
          obj["x-jike-refresh-token"] || obj.refreshToken || obj.refresh_token || "",
        ).trim();
        if (r) refresh = r;
      }
    }
  }
  if (access) {
    host.secretSet(SEC_ACCESS_TOKEN, access);
  }
  if (refresh) {
    host.secretSet(SEC_REFRESH_TOKEN, refresh);
  }
  return { access, refresh };
}

function buildApiHeaders(
  includeAuth = true,
  extra?: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = {
    OS: "android",
    "OS-Version": "34",
    Manufacturer: "Google",
    Model: "Pixel 8",
    Resolution: "1080x2400",
    Market: "official",
    ApplicationId: "app.podcast.cosmos",
    "App-Version": "3.7.2",
    "App-BuildNo": "2214",
    "x-jike-device-id": getDeviceId(),
    "User-Agent": APP_UA,
    Timezone: "Asia/Shanghai",
    "Local-Time": formatLocalTimeIso(),
    Accept: "application/json",
  };
  if (includeAuth) {
    const token = getAccessToken();
    if (token) {
      headers["x-jike-access-token"] = token;
    }
  }
  if (extra) {
    for (const k of Object.keys(extra)) {
      headers[k] = extra[k];
    }
  }
  return headers;
}

function buildWebApiHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "x-midway-app-id": MIDWAY_APP_ID,
    "x-jike-allow-app-token-in-cookie": "true",
    "x-jike-device-id": getDeviceId(),
    Origin: "https://accounts.xiaoyuzhoufm.com",
    Referer: "https://accounts.xiaoyuzhoufm.com/",
    "User-Agent": WEB_UA,
  };
  if (extra) {
    for (const k of Object.keys(extra)) {
      headers[k] = extra[k];
    }
  }
  return headers;
}

// ---------- Single-Flight Token Refresh & Core API Request ----------

let refreshInFlight: Promise<boolean> | null = null;

async function refreshTokensSingleFlight(): Promise<boolean> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  const run = (async (): Promise<boolean> => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return false;
    const prevAccess = getAccessToken();
    const extra: Record<string, string> = {
      "x-jike-refresh-token": refreshToken,
    };
    if (prevAccess) {
      extra["x-jike-access-token"] = prevAccess;
    }
    const resp = await fetch(getApiBase() + "/app_auth_tokens.refresh", {
      method: "POST",
      headers: buildApiHeaders(false, extra),
    });
    const raw = await resp.text();
    const parsed = safeJsonParse<any>(raw);
    const fromHeaders = captureTokensFromHeaders(resp.headers);
    const fromBody = !fromHeaders.access || !fromHeaders.refresh
      ? captureTokensFromBody(parsed)
      : { access: "", refresh: "" };
    if (!resp.ok) {
      return false;
    }
    let gotAccess = fromHeaders.access || fromBody.access;
    if (!gotAccess) {
      const fromCookies = readTokensFromCookies();
      if (fromCookies.access && fromCookies.access !== prevAccess) {
        gotAccess = fromCookies.access;
        host.secretSet(SEC_ACCESS_TOKEN, gotAccess);
      }
      if (fromCookies.refresh && fromCookies.refresh !== refreshToken) {
        host.secretSet(SEC_REFRESH_TOKEN, fromCookies.refresh);
      }
    }
    return Boolean(gotAccess || (host.secretGet(SEC_ACCESS_TOKEN) || "").trim());
  })();

  refreshInFlight = run;
  try {
    return await run;
  } finally {
    if (refreshInFlight === run) {
      refreshInFlight = null;
    }
  }
}

async function apiRequest<T = any>(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  opts?: { includeAuth?: boolean; _retried?: boolean },
): Promise<T> {
  const includeAuth = opts?.includeAuth !== false;
  const fullUrl = getApiBase() + (path.startsWith("/") ? path : "/" + path);
  const headers = buildApiHeaders(includeAuth);
  const sentAccessToken = headers["x-jike-access-token"] || "";

  const init: RequestInit = { method, headers };
  if (method !== "GET" && body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const resp = await fetch(fullUrl, init);
  captureTokensFromHeaders(resp.headers);

  if (
    resp.status === 401 &&
    includeAuth &&
    !opts?._retried &&
    (sentAccessToken !== "" || getRefreshToken() !== "")
  ) {
    const currentAccess = (host.secretGet(SEC_ACCESS_TOKEN) || "").trim();
    let refreshed = false;
    if (currentAccess && currentAccess !== sentAccessToken) {
      refreshed = true;
    } else if (getRefreshToken()) {
      refreshed = await refreshTokensSingleFlight();
    }
    if (refreshed) {
      return apiRequest<T>(method, path, body, {
        includeAuth,
        _retried: true,
      });
    }
  }

  const raw = await resp.text();
  const parsed = safeJsonParse<any>(raw);

  if (!resp.ok) {
    const code = Number(parsed?.code ?? parsed?.error?.code ?? 0);
    const needLogin = resp.status === 401;
    throw new XyzApiError(
      resp.status,
      Number.isFinite(code) ? code : 0,
      extractErrorMessage(parsed, resp.status),
      needLogin,
    );
  }

  return (parsed ?? {}) as T;
}

// ---------- Auth, QR Login, Cookie Import & Logout ----------

function extractProfileUser(raw: any): {
  uid: string;
  nickname: string;
  avatar: string;
} | null {
  if (!raw || typeof raw !== "object") return null;
  const candidates = [raw.data?.user, raw.data, raw.user, raw];
  for (let i = 0; i < candidates.length; i++) {
    const u = candidates[i];
    if (!u || typeof u !== "object") continue;
    const uid = String(u.uid || u.id || "").trim();
    const nickname = String(u.nickname || u.name || "").trim();
    if (uid || nickname) {
      const avatar = pickImageUrl(u.avatar);
      return {
        uid,
        nickname: nickname || uid,
        avatar,
      };
    }
  }
  return null;
}

async function fetchProfile(): Promise<{
  uid: string;
  nickname: string;
  avatar: string;
} | null> {
  const res = await apiRequest<any>("GET", "/v1/profile/get");
  const profile = extractProfileUser(res);
  if (profile) {
    host.kvSet(
      KV_PROFILE_CACHE,
      JSON.stringify({ at: host.nowMillis(), ...profile }),
    );
  }
  return profile;
}

export async function qrStart(): Promise<XyzQRCreateResult> {
  const resp = await fetch(getWebApiBase() + "/v1/auth/qrcode/create", {
    method: "POST",
    headers: buildWebApiHeaders(),
    body: JSON.stringify({ clientId: "xyz-web" }),
  });
  const raw = await resp.text();
  const parsed = safeJsonParse<any>(raw);
  if (!resp.ok) {
    throw new XyzApiError(
      resp.status,
      Number(parsed?.code ?? 0) || 0,
      extractErrorMessage(parsed, resp.status),
      false,
    );
  }
  const payload =
    parsed?.data && typeof parsed.data === "object" && (parsed.data.id || parsed.data.url)
      ? parsed.data
      : parsed;
  const id = String(payload?.id || payload?.sessionId || "").trim();
  const url = String(payload?.url || payload?.qrUrl || "").trim();
  if (!id || !url) {
    throw new Error("小宇宙未返回有效的登录二维码，请稍后重试");
  }
  return { id, url };
}

export async function qrPoll(sessionId: string): Promise<XyzQRPollResult> {
  const id = (sessionId || "").trim();
  if (!id) {
    return { status: "failed", message: "缺少二维码会话 ID" };
  }
  const resp = await fetch(getWebApiBase() + "/v1/auth/qrcode/login", {
    method: "POST",
    headers: buildWebApiHeaders(),
    body: JSON.stringify({ id }),
  });
  const raw = await resp.text();
  const parsed = safeJsonParse<any>(raw);
  const code = Number(parsed?.code ?? parsed?.error?.code ?? 0);

  if (resp.status === 401 && code === 21) {
    return { status: "expired", message: "二维码已过期，请刷新重试" };
  }

  const rawStatus = String(parsed?.status || parsed?.data?.status || "")
    .trim()
    .toUpperCase();

  if (rawStatus === "EXPIRED") {
    return { status: "expired", message: "二维码已过期，请刷新重试" };
  }
  if (!resp.ok) {
    return { status: "failed", message: extractErrorMessage(parsed, resp.status) };
  }
  if (rawStatus === "WAITTING" || rawStatus === "WAITING") {
    return { status: "waiting" };
  }
  if (rawStatus === "SCANNED") {
    return { status: "scanned", message: "已扫码，请在小宇宙 App 中确认登录" };
  }
  if (rawStatus === "CANCELED" || rawStatus === "CANCELLED") {
    return { status: "failed", message: "已在小宇宙 App 端取消登录" };
  }
  if (rawStatus === "CONFIRMED" || rawStatus === "USED") {
    const fromHeaders = captureTokensFromHeaders(resp.headers);
    const fromBody = !fromHeaders.access || !fromHeaders.refresh
      ? captureTokensFromBody(parsed)
      : { access: "", refresh: "" };
    let access = fromHeaders.access || fromBody.access;
    let refresh = fromHeaders.refresh || fromBody.refresh;
    if (!access || !refresh) {
      const fromCookies = readTokensFromCookies();
      if (!access && fromCookies.access) {
        access = fromCookies.access;
        host.secretSet(SEC_ACCESS_TOKEN, access);
      }
      if (!refresh && fromCookies.refresh) {
        refresh = fromCookies.refresh;
        host.secretSet(SEC_REFRESH_TOKEN, refresh);
      }
    }
    host.kvSet(KV_PROFILE_CACHE, null);
    if (!access && !refresh) {
      return {
        status: "failed",
        message: "扫码已确认但未获取到登录凭证，请重试或改用导入 Cookie",
      };
    }
    const profile = await fetchProfile().catch(() => null);
    const fallbackName = String(
      parsed?.user?.nickname || parsed?.data?.user?.nickname || "",
    ).trim();
    return {
      status: "confirmed",
      account: profile?.nickname || fallbackName || undefined,
    };
  }

  return { status: "waiting" };
}

interface ParsedImportCreds {
  accessToken: string;
  refreshToken: string;
  cookiePairs: Array<{ name: string; value: string }>;
}

function unquote(s: string): string {
  const t = s.trim();
  if (
    t.length >= 2 &&
    ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))
  ) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function recordImportedPair(
  out: ParsedImportCreds,
  rawName: string,
  rawValue: string,
  asCookie: boolean,
): void {
  const name = rawName.trim();
  const value = unquote(rawValue);
  if (!name || !value) return;
  const lower = name.toLowerCase();
  if (
    lower === "x-jike-access-token" ||
    lower === "access_token" ||
    lower === "accesstoken"
  ) {
    if (!out.accessToken) out.accessToken = value;
    if (asCookie || lower === "x-jike-access-token") {
      out.cookiePairs.push({ name: "x-jike-access-token", value });
    }
    return;
  }
  if (
    lower === "x-jike-refresh-token" ||
    lower === "refresh_token" ||
    lower === "refreshtoken"
  ) {
    if (!out.refreshToken) out.refreshToken = value;
    if (asCookie || lower === "x-jike-refresh-token") {
      out.cookiePairs.push({ name: "x-jike-refresh-token", value });
    }
    return;
  }
  if (asCookie) {
    out.cookiePairs.push({ name, value });
  }
}

function parseCookieStringInto(out: ParsedImportCreds, cookieStr: string): void {
  const cleaned = cookieStr.replace(/^cookie\s*:/i, "").trim();
  const parts = cleaned.split(";");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    recordImportedPair(out, k, v, true);
  }
}

function parseImportedCredentials(raw: string): ParsedImportCreds {
  const text = (raw || "").trim();
  if (!text) {
    throw new Error("请先粘贴小宇宙 Cookie、Token JSON 或 Copy as cURL 命令");
  }
  const out: ParsedImportCreds = {
    accessToken: "",
    refreshToken: "",
    cookiePairs: [],
  };

  // 1. JSON (Cookie-Editor array or token/cookie object)
  if (text.startsWith("{") || text.startsWith("[")) {
    const parsed = safeJsonParse<any>(text);
    if (Array.isArray(parsed)) {
      for (let i = 0; i < parsed.length; i++) {
        const item = parsed[i];
        if (item && typeof item === "object") {
          const name = String(item.name || item.key || "").trim();
          const val = String(item.value ?? "").trim();
          recordImportedPair(out, name, val, true);
        }
      }
      return out;
    }
    if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.cookies)) {
        for (let i = 0; i < parsed.cookies.length; i++) {
          const item = parsed.cookies[i];
          if (item && typeof item === "object") {
            recordImportedPair(
              out,
              String(item.name || item.key || ""),
              String(item.value ?? ""),
              true,
            );
          }
        }
      }
      if (typeof parsed.cookie === "string") {
        parseCookieStringInto(out, parsed.cookie);
      }
      if (typeof parsed.Cookie === "string") {
        parseCookieStringInto(out, parsed.Cookie);
      }
      for (const k of Object.keys(parsed)) {
        const v = parsed[k];
        if (typeof v === "string") {
          const lower = k.toLowerCase();
          if (lower === "cookie") continue;
          const isTokenKey =
            lower === "x-jike-access-token" ||
            lower === "x-jike-refresh-token" ||
            lower === "access_token" ||
            lower === "accesstoken" ||
            lower === "refresh_token" ||
            lower === "refreshtoken";
          recordImportedPair(out, k, v, !isTokenKey);
        }
      }
      return out;
    }
  }

  // 2. cURL command
  if (/^\s*curl\b/i.test(text)) {
    const joined = text.replace(/\\\r?\n/g, " ");
    const headerRe =
      /(?:^|\s)(?:-H|--header)(?:\s+|=)(?:\$'([^']*)'|'([^']*)'|"((?:\\.|[^"])*)")/gi;
    let m: RegExpExecArray | null;
    while ((m = headerRe.exec(joined)) !== null) {
      const hdr = (m[1] ?? m[2] ?? (m[3] ? m[3].replace(/\\"/g, '"') : "")).trim();
      const colon = hdr.indexOf(":");
      if (colon <= 0) continue;
      const hName = hdr.slice(0, colon).trim().toLowerCase();
      const hVal = hdr.slice(colon + 1).trim();
      if (hName === "cookie") {
        parseCookieStringInto(out, hVal);
      } else if (
        hName === "x-jike-access-token" ||
        hName === "x-jike-refresh-token"
      ) {
        recordImportedPair(out, hName, hVal, false);
      }
    }
    const cookieFlagRe =
      /(?:^|\s)(?:-b|--cookie)(?:\s+|=)(?:\$'([^']*)'|'([^']*)'|"((?:\\.|[^"])*)")/gi;
    while ((m = cookieFlagRe.exec(joined)) !== null) {
      const cVal = (m[1] ?? m[2] ?? (m[3] ? m[3].replace(/\\"/g, '"') : "")).trim();
      if (cVal) {
        parseCookieStringInto(out, cVal);
      }
    }
    return out;
  }

  // 3. Netscape cookies.txt
  const lines = text.split(/\r?\n/);
  let sawNetscape = false;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith("#HttpOnly_")) {
      line = line.slice("#HttpOnly_".length);
    } else if (line.startsWith("#")) {
      continue;
    }
    const cols = line.split("\t");
    if (cols.length >= 7) {
      sawNetscape = true;
      recordImportedPair(out, cols[5], cols[6], true);
    }
  }
  if (sawNetscape) {
    return out;
  }

  // 4. Raw Cookie string or raw HTTP headers (one per line)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (/^cookie\s*:/i.test(line)) {
      parseCookieStringInto(out, line);
      continue;
    }
    const colon = line.indexOf(":");
    const eq = line.indexOf("=");
    if (colon > 0 && (eq < 0 || colon < eq)) {
      const hName = line.slice(0, colon).trim();
      const hVal = line.slice(colon + 1).trim();
      if (hName.toLowerCase() === "cookie") {
        parseCookieStringInto(out, hVal);
      } else {
        recordImportedPair(out, hName, hVal, false);
      }
    } else if (eq > 0) {
      parseCookieStringInto(out, line);
    }
  }
  return out;
}

function buildDedupCookieHeader(pairs: Array<{ name: string; value: string }>): string {
  const map = new Map<string, string>();
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (p.name && p.value && !/[\r\n]/.test(p.name) && !/[\r\n]/.test(p.value)) {
      map.set(p.name, p.value);
    }
  }
  const out: string[] = [];
  map.forEach((v, k) => {
    out.push(`${k}=${v}`);
  });
  return out.join("; ");
}

export async function importCookie(raw: string): Promise<void> {
  const parsed = parseImportedCredentials(raw);
  if (!parsed.accessToken && !parsed.refreshToken) {
    throw new Error(
      "未找到小宇宙登录凭证（x-jike-access-token / x-jike-refresh-token），请粘贴已登录状态下的 Cookie、JSON 或 Copy as cURL 命令",
    );
  }

  const prevAccess = (host.secretGet(SEC_ACCESS_TOKEN) || "").trim();
  const prevRefresh = (host.secretGet(SEC_REFRESH_TOKEN) || "").trim();

  if (parsed.accessToken) {
    host.secretSet(SEC_ACCESS_TOKEN, parsed.accessToken);
  } else {
    host.secretDelete(SEC_ACCESS_TOKEN);
  }
  if (parsed.refreshToken) {
    host.secretSet(SEC_REFRESH_TOKEN, parsed.refreshToken);
  } else {
    host.secretDelete(SEC_REFRESH_TOKEN);
  }

  const cookieHeader = buildDedupCookieHeader(parsed.cookiePairs);
  if (cookieHeader) {
    try {
      host.importCookie(cookieHeader, "https://xiaoyuzhoufm.com");
      if (isBaseOverridden()) {
        host.importCookie(cookieHeader, getApiBase());
      }
    } catch {
      // secrets alone suffice for API requests
    }
  }

  host.kvSet(KV_PROFILE_CACHE, null);

  try {
    const profile = await fetchProfile();
    if (!profile || (!profile.uid && !profile.nickname)) {
      throw new Error("小宇宙登录凭证校验失败，请确认 Cookie 未过期");
    }
  } catch (err) {
    if (prevAccess) {
      host.secretSet(SEC_ACCESS_TOKEN, prevAccess);
    } else {
      host.secretDelete(SEC_ACCESS_TOKEN);
    }
    if (prevRefresh) {
      host.secretSet(SEC_REFRESH_TOKEN, prevRefresh);
    } else {
      host.secretDelete(SEC_REFRESH_TOKEN);
    }
    if (!prevAccess && !prevRefresh) {
      try {
        host.clearCookies();
      } catch {
        // ignore
      }
    }
    if (err instanceof XyzApiError && err.needLogin) {
      throw new Error("小宇宙登录凭证无效或已过期，请重新扫码登录或复制最新 Cookie");
    }
    throw err instanceof Error
      ? err
      : new Error("小宇宙登录凭证校验失败，请稍后重试");
  }
}

export async function logout(): Promise<void> {
  host.secretDelete(SEC_ACCESS_TOKEN);
  host.secretDelete(SEC_REFRESH_TOKEN);
  host.kvSet(KV_PROFILE_CACHE, null);
  try {
    host.clearCookies();
  } catch {
    // ignore in webLogin mode
  }
}

export async function authStatus(): Promise<XyzAuthState> {
  if (!hasCredentials()) {
    return { signedIn: false };
  }
  try {
    const profile = await fetchProfile();
    if (!profile || (!profile.uid && !profile.nickname)) {
      return { signedIn: false };
    }
    return {
      signedIn: true,
      userId: profile.uid || undefined,
      nickname: profile.nickname || undefined,
      avatar: profile.avatar || undefined,
    };
  } catch (err) {
    if (err instanceof XyzApiError && (err.status === 401 || err.needLogin)) {
      host.kvSet(KV_PROFILE_CACHE, null);
      return { signedIn: false };
    }
    throw err;
  }
}

// ---------- Discovery, Top Lists & Categories ----------

function toListResult<T>(res: any): XyzListResult<T> {
  const data = Array.isArray(res?.data) ? (res.data as T[]) : [];
  const out: XyzListResult<T> = { data };
  if (res?.loadMoreKey !== undefined && res?.loadMoreKey !== null) {
    out.loadMoreKey = res.loadMoreKey;
  }
  if (typeof res?.total === "number") {
    out.total = res.total;
  }
  if (typeof res?.totalCount === "number") {
    out.totalCount = res.totalCount;
  }
  return out;
}

export async function fetchDiscoveryFeed(
  loadMoreKey?: unknown,
): Promise<XyzListResult<any>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/discovery-feed/list", {
    returnAll: false,
    loadMoreKey: lmk,
  });
  return toListResult<any>(res);
}

export async function fetchDiscoveryEpisodeRecommend(
  loadMoreKey?: unknown,
): Promise<XyzListResult<any>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>(
    "POST",
    "/v1/discovery-episode-recommend/list",
    { loadMoreKey: lmk },
  );
  if (Array.isArray(res?.data)) {
    return toListResult<any>(res);
  }
  if (Array.isArray(res?.data?.target)) {
    return {
      data: res.data.target,
      loadMoreKey: res?.loadMoreKey ?? res?.data?.loadMoreKey,
    };
  }
  return toListResult<any>(res);
}

export async function fetchEditorPick(
  loadMoreKey?: unknown,
): Promise<XyzListResult<any>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/editor-pick/list", {
    loadMoreKey: lmk,
  });
  return toListResult<any>(res);
}

export async function fetchTopLists(): Promise<XyzTopList[]> {
  const res = await apiRequest<any>("POST", "/v1/top-list/list", {
    omitItems: false,
  });
  if (Array.isArray(res?.data)) return res.data as XyzTopList[];
  if (Array.isArray(res)) return res as XyzTopList[];
  return [];
}

export async function fetchTopListDetail(category: string): Promise<XyzTopList> {
  const res = await apiRequest<any>(
    "GET",
    "/v1/top-list/get?category=" + encodeURIComponent(category),
  );
  const raw = (res?.data && typeof res.data === "object" ? res.data : res) || {};
  return {
    ...raw,
    category: String(raw.category || category),
    items: Array.isArray(raw.items) ? raw.items : [],
  } as XyzTopList;
}

export async function fetchCategories(): Promise<XyzCategory[]> {
  const extract = (res: any): XyzCategory[] => {
    if (Array.isArray(res?.data)) return res.data as XyzCategory[];
    if (Array.isArray(res?.data?.categories)) {
      return res.data.categories as XyzCategory[];
    }
    if (Array.isArray(res?.categories)) return res.categories as XyzCategory[];
    return [];
  };
  try {
    const res = await apiRequest<any>("POST", "/v1/category/podcast/list-all", {});
    const list = extract(res);
    if (list.length > 0) return list;
  } catch (err) {
    if (err instanceof XyzApiError && err.needLogin) throw err;
  }
  const fallback = await apiRequest<any>("POST", "/v1/category/list-all", {});
  return extract(fallback);
}

export async function fetchCategoryFeed(
  categoryId: string,
  loadMoreKey?: unknown,
): Promise<XyzListResult<any>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/category-feed/list", {
    categoryId,
    count: 15,
    loadMoreKey: lmk,
  });
  return toListResult<any>(res);
}

export async function fetchCategoryPodcasts(
  categoryId: string,
  tab?: string,
  loadMoreKey?: unknown,
): Promise<XyzListResult<XyzPodcast>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/category/podcast/list-by-tab", {
    categoryId,
    tab: tab || "ALL",
    omitSubscribed: false,
    loadMoreKey: lmk,
  });
  return toListResult<XyzPodcast>(res);
}

// ---------- Subscriptions, Inbox & History ----------

export async function fetchInbox(
  loadMoreKey?: unknown,
  limit?: number,
): Promise<XyzListResult<XyzEpisode>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v2/inbox/list", {
    limit: limit || 25,
    loadMoreKey: lmk,
  });
  return toListResult<XyzEpisode>(res);
}

export async function fetchSubscriptions(
  sortBy?: string,
  sortOrder?: string,
  loadMoreKey?: unknown,
  limit?: number,
): Promise<XyzListResult<XyzPodcast>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/subscription/list", {
    limit: limit || 25,
    sortBy: sortBy || "latestEpisodePubDate",
    sortOrder: sortOrder || "desc",
    loadMoreKey: lmk,
  });
  return toListResult<XyzPodcast>(res);
}

export async function fetchPlayedEpisodes(
  loadMoreKey?: unknown,
  limit?: number,
): Promise<XyzListResult<XyzEpisode>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/episode-played/list", {
    limit: limit || 25,
    loadMoreKey: lmk,
  });
  return toListResult<XyzEpisode>(res);
}

export async function fetchFavoriteEpisodes(
  loadMoreKey?: unknown,
  limit?: number,
): Promise<XyzListResult<XyzEpisode>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/favorite/list", {
    limit: limit || 25,
    loadMoreKey: lmk,
  });
  return toListResult<XyzEpisode>(res);
}

// ---------- Search & Suggest ----------

export async function searchContent(
  keyword: string,
  type?: string,
  loadMoreKey?: unknown,
  limit?: number,
): Promise<XyzListResult<any>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/search/create", {
    keyword,
    type: type || "ALL",
    limit: limit || 20,
    loadMoreKey: lmk,
  });
  return toListResult<any>(res);
}

export async function searchSuggest(keyword: string): Promise<XyzSuggestResult> {
  const res = await apiRequest<any>("POST", "/v1/search/suggest", { keyword });
  const raw = res?.data !== undefined ? res.data : res;
  const podcasts: XyzPodcast[] = [];
  const keywords: string[] = [];
  const seenPod = new Set<string>();
  const seenKw = new Set<string>();
  const data: any[] = [];

  const pushPodcast = (p: any) => {
    if (!p || typeof p !== "object") return;
    const pid = String(p.pid || "").trim();
    if (!pid || seenPod.has(pid)) return;
    seenPod.add(pid);
    podcasts.push(p as XyzPodcast);
  };
  const pushKeyword = (s: unknown) => {
    const t = String(s || "").trim();
    if (!t || seenKw.has(t)) return;
    seenKw.add(t);
    keywords.push(t);
  };

  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      data.push(item);
      if (typeof item === "string") {
        pushKeyword(item);
      } else if (item && typeof item === "object") {
        if (item.podcast && typeof item.podcast === "object") {
          pushPodcast(item.podcast);
        } else if (item.pid && item.title) {
          pushPodcast(item);
        }
        const kw = item.keyword || item.word || item.text || item.query;
        if (kw) pushKeyword(kw);
      }
    }
  } else if (raw && typeof raw === "object") {
    const podList = Array.isArray(raw.podcasts) ? raw.podcasts : [];
    for (let i = 0; i < podList.length; i++) {
      pushPodcast(podList[i]);
      data.push({ type: "PODCAST", podcast: podList[i] });
    }
    const kwLists = [raw.keywords, raw.words, raw.suggestions, raw.items];
    for (let j = 0; j < kwLists.length; j++) {
      const arr = kwLists[j];
      if (!Array.isArray(arr)) continue;
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if (typeof item === "string") {
          pushKeyword(item);
          data.push({ type: "KEYWORD", keyword: item });
        } else if (item && typeof item === "object") {
          if (item.podcast) pushPodcast(item.podcast);
          else if (item.pid && item.title) pushPodcast(item);
          const kw = item.keyword || item.word || item.text || item.query;
          if (kw) pushKeyword(kw);
          data.push(item);
        }
      }
    }
  }

  return { data, podcasts, keywords };
}

export async function searchPreset(): Promise<XyzSearchPresetResult> {
  const res = await apiRequest<any>("GET", "/v1/search/get-preset");
  const raw = res?.data !== undefined ? res.data : res;
  const keywords: string[] = [];
  const seen = new Set<string>();
  const pushKw = (v: unknown) => {
    const s = String(v || "").trim();
    if (!s || seen.has(s)) return;
    seen.add(s);
    keywords.push(s);
  };

  let text = "";
  if (typeof raw === "string") {
    text = raw.trim();
    pushKw(text);
  } else if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      if (typeof item === "string") {
        pushKw(item);
      } else if (item && typeof item === "object") {
        pushKw(item.text || item.keyword || item.word || item.query || item.title);
      }
    }
    text = keywords[0] || "";
  } else if (raw && typeof raw === "object") {
    text = String(raw.text || raw.preset || raw.keyword || "").trim();
    if (text) pushKw(text);
    const arrays = [
      raw.presets,
      raw.hotKeywords,
      raw.keywords,
      raw.hotWords,
      raw.items,
      raw.words,
    ];
    for (let j = 0; j < arrays.length; j++) {
      const arr = arrays[j];
      if (!Array.isArray(arr)) continue;
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if (typeof item === "string") {
          pushKw(item);
        } else if (item && typeof item === "object") {
          pushKw(item.text || item.keyword || item.word || item.query || item.title);
        }
      }
    }
    if (!text && keywords.length > 0) {
      text = keywords[0];
    }
  }

  return { data: raw, text, keywords };
}

// ---------- Podcast, Episode, Media & Video ----------

export async function fetchPodcast(pid: string): Promise<XyzPodcast> {
  const res = await apiRequest<any>(
    "GET",
    "/v1/podcast/get?pid=" + encodeURIComponent(pid),
  );
  return (res?.data ?? res) as XyzPodcast;
}

export async function fetchEpisode(eid: string): Promise<XyzEpisode> {
  const res = await apiRequest<any>(
    "GET",
    "/v1/episode/get?eid=" + encodeURIComponent(eid),
  );
  return (res?.data ?? res) as XyzEpisode;
}

export async function fetchPodcastEpisodes(
  pid: string,
  order?: string,
  loadMoreKey?: unknown,
  limit?: number,
): Promise<XyzListResult<XyzEpisode>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/episode/list", {
    pid,
    order: order || "desc",
    limit: limit || 25,
    loadMoreKey: lmk,
  });
  return toListResult<XyzEpisode>(res);
}

export async function fetchRelatedEpisodes(eid: string): Promise<XyzEpisode[]> {
  const res = await apiRequest<any>("POST", "/v1/related-episode/list", { eid });
  const rawList = Array.isArray(res?.data)
    ? res.data
    : Array.isArray(res?.data?.episodes)
      ? res.data.episodes
      : [];
  const out: XyzEpisode[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== "object") continue;
    if (item.eid) {
      out.push(item as XyzEpisode);
    } else if (item.episode && item.episode.eid) {
      out.push(item.episode as XyzEpisode);
    }
  }
  return out;
}

export async function fetchAISummaryBrief(eid: string): Promise<string> {
  try {
    const res = await apiRequest<any>(
      "POST",
      "/v1/ai-summary/episode/retrieve-brief",
      { eid },
    );
    return String(
      res?.data?.summary?.brief ||
        res?.summary?.brief ||
        res?.data?.brief ||
        "",
    ).trim();
  } catch {
    return "";
  }
}

export async function fetchPrivateMedia(
  eid: string,
  mediaKey?: string,
): Promise<XyzPrivateMediaResult> {
  let path = "/v1/private-media/get?eid=" + encodeURIComponent(eid);
  if (mediaKey && mediaKey.trim()) {
    path += "&key=" + encodeURIComponent(mediaKey.trim());
  }
  const res = await apiRequest<any>("GET", path);
  const d = res?.data && typeof res.data === "object" ? res.data : res;
  const url = String(
    d?.media?.source?.url ||
      d?.source?.url ||
      d?.url ||
      d?.enclosure?.url ||
      "",
  ).trim();
  const mimeType = String(d?.media?.mimeType || d?.mimeType || "").trim() || undefined;
  return { url, mimeType };
}

function detectVideoUrlKind(url: string, mimeType?: string): string {
  const cleanUrl = url.split(/[?#]/)[0].toLowerCase();
  const mime = (mimeType || "").toLowerCase();
  if (
    cleanUrl.endsWith(".m3u8") ||
    mime.includes("mpegurl") ||
    mime.includes("hls")
  ) {
    return "hls";
  }
  if (cleanUrl.endsWith(".mp4") || mime.includes("mp4")) {
    return "mp4";
  }
  if (cleanUrl.endsWith(".flv") || mime.includes("flv")) {
    return "flv";
  }
  return "mp4";
}

function collectVideoStreams(
  node: any,
  out: XyzVideoStreamOption[],
  seen: Set<string>,
  depth = 0,
): void {
  if (!node || depth > 5) return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      collectVideoStreams(node[i], out, seen, depth + 1);
    }
    return;
  }
  if (typeof node !== "object") return;

  const quality = String(
    node.quality || node.definition || node.resolution || node.name || "",
  ).trim();
  const mimeType = String(node.mimeType || node.mime_type || node.format || "").trim();
  const labelBase = String(node.label || "").trim();
  const headers =
    node.headers && typeof node.headers === "object"
      ? (node.headers as Record<string, string>)
      : undefined;

  const pushUrl = (rawUrl: unknown, hintKind?: string) => {
    const u = String(rawUrl || "").trim();
    if (!u || !/^https?:\/\//i.test(u) || seen.has(u)) return;
    seen.add(u);
    const kind = hintKind || detectVideoUrlKind(u, mimeType);
    const label =
      labelBase ||
      (quality ? `视频播客 (${quality})` : kind === "hls" ? "视频播客 (HLS)" : "视频播客");
    out.push({
      url: u,
      urlKind: kind,
      label,
      quality: quality || undefined,
      mimeType: mimeType || undefined,
      headers,
    });
  };

  pushUrl(node.hlsUrl || node.hls_url || node.masterPlaylistUrl || node.m3u8Url, "hls");
  pushUrl(node.mp4Url || node.mp4_url, "mp4");
  pushUrl(node.playUrl || node.play_url || node.mainUrl || node.main_url);
  pushUrl(node.url || node.sourceUrl || node.src);
  pushUrl(node.backupUrl || node.backup_url);

  const nestedKeys = [
    "streams",
    "qualities",
    "formats",
    "playUrls",
    "urls",
    "videoList",
    "definitionList",
    "sources",
    "playInfo",
    "playback",
    "video",
    "source",
    "media",
  ];
  for (let i = 0; i < nestedKeys.length; i++) {
    const child = node[nestedKeys[i]];
    if (child && typeof child === "object") {
      collectVideoStreams(child, out, seen, depth + 1);
    }
  }
}

export async function fetchEpisodeVideoPlayback(
  eid: string,
): Promise<XyzVideoPlaybackResult> {
  const res = await apiRequest<any>(
    "GET",
    "/v1/episode-video/playback/get?eid=" + encodeURIComponent(eid),
  );
  const raw = res?.data !== undefined ? res.data : res;
  const streams: XyzVideoStreamOption[] = [];
  collectVideoStreams(raw, streams, new Set<string>());
  return {
    url: streams[0]?.url || "",
    urlKind: streams[0]?.urlKind || "",
    streams,
    raw,
  };
}

// ---------- Playback Progress ----------

export async function fetchPlaybackProgress(
  eids: string[],
): Promise<XyzPlaybackProgress[]> {
  if (!Array.isArray(eids) || eids.length === 0) return [];
  const clean = eids.map((id) => String(id || "").trim()).filter(Boolean);
  if (clean.length === 0) return [];
  const res = await apiRequest<any>("POST", "/v1/playback-progress/list", {
    eids: clean,
  });
  return Array.isArray(res?.data) ? (res.data as XyzPlaybackProgress[]) : [];
}

export async function updatePlaybackProgress(
  eid: string,
  pid: string,
  progressSec: number,
): Promise<void> {
  await apiRequest<any>("POST", "/v1/playback-progress/update", {
    data: [
      {
        eid,
        pid,
        progress: Math.max(0, Math.floor(progressSec)),
        playedAt: new Date(host.nowMillis()).toISOString(),
      },
    ],
  });
}

export async function markEpisodePlayed(eid: string): Promise<void> {
  await apiRequest<any>("POST", "/v1/episode-played/create", { eid });
}

export async function markEpisodeFinished(eid: string): Promise<void> {
  await apiRequest<any>("POST", "/v1/episode-finished/create", { eid });
}

// ---------- Comments & Interactions ----------

export async function fetchPrimaryComments(
  eid: string,
  order?: string,
  loadMoreKey?: unknown,
): Promise<XyzListResult<XyzComment>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/comment/list-primary", {
    owner: { type: "EPISODE", id: eid },
    order: order || "HOT",
    loadMoreKey: lmk,
  });
  return toListResult<XyzComment>(res);
}

export async function fetchCommentThread(
  primaryCommentId: string,
  loadMoreKey?: unknown,
): Promise<XyzListResult<XyzComment>> {
  const lmk = normalizeLoadMoreKey(loadMoreKey);
  const res = await apiRequest<any>("POST", "/v1/comment/list-thread/v2", {
    primaryCommentId,
    order: "SMART",
    loadMoreKey: lmk,
  });
  return toListResult<XyzComment>(res);
}

export async function postEpisodeComment(
  eid: string,
  text: string,
  replyToCommentId?: string,
): Promise<XyzComment> {
  const replyId = (replyToCommentId || "").trim() || undefined;
  const res = await apiRequest<any>("POST", "/v1/comment/create", {
    owner: { type: "EPISODE", id: eid },
    text,
    replyToCommentId: replyId,
  });
  const c = res?.data?.comment ?? res?.data ?? res;
  return c as XyzComment;
}

export async function updateFavorite(
  eid: string,
  favorited: boolean,
): Promise<void> {
  await apiRequest<any>("POST", "/v1/favorite/update", {
    eid,
    favorited: Boolean(favorited),
  });
}

export async function updateSubscription(
  pid: string,
  subscribed: boolean,
): Promise<void> {
  await apiRequest<any>("POST", "/v1/subscription/update", {
    pid,
    mode: subscribed ? "ON" : "OFF",
  });
}

export async function createClap(
  eid: string,
  timestampSec?: number,
): Promise<void> {
  await apiRequest<any>("POST", "/v1/clap/create", {
    eid,
    duration: 0,
    timestamp: Math.max(0, Math.floor(timestampSec || 0)),
  });
}

export async function updateEpisodeLike(
  eid: string,
  liked: boolean,
): Promise<void> {
  await apiRequest<any>("POST", "/v1/like/update", {
    target: { type: "EPISODE", id: eid },
    liked: Boolean(liked),
  });
}

// ---------- Guest SSR Web Fallback (__NEXT_DATA__) ----------

function extractNextData(html: string): any {
  const m =
    /<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(
      html,
    );
  if (!m || !m[1]) {
    throw new Error("未能从网页中解析小宇宙页面数据（缺少 __NEXT_DATA__）");
  }
  const parsed = safeJsonParse<any>(m[1].trim());
  if (!parsed || typeof parsed !== "object") {
    throw new Error("小宇宙网页数据格式无效");
  }
  return parsed;
}

async function fetchWebHtml(path: string): Promise<string> {
  const url = getWebBase() + (path.startsWith("/") ? path : "/" + path);
  const resp = await fetch(url, {
    method: "GET",
    headers: {
      "User-Agent": WEB_UA,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9",
    },
  });
  const html = await resp.text();
  if (!resp.ok) {
    throw new XyzApiError(
      resp.status,
      0,
      `获取小宇宙网页失败 (HTTP ${resp.status})`,
      false,
    );
  }
  return html;
}

export async function fetchWebEpisode(eid: string): Promise<{
  episode: XyzEpisode;
  comments: XyzComment[];
}> {
  const html = await fetchWebHtml("/episode/" + encodeURIComponent(eid));
  const nextData = extractNextData(html);
  const pageProps = nextData?.props?.pageProps || {};
  const episode = pageProps.episode as XyzEpisode | undefined;
  if (!episode || !episode.eid) {
    throw new Error("未在网页中找到对应的小宇宙单集");
  }
  const comments = Array.isArray(pageProps.comments)
    ? (pageProps.comments as XyzComment[])
    : [];
  return { episode, comments };
}

export async function fetchWebPodcast(pid: string): Promise<{
  podcast: XyzPodcast;
  episodes: XyzEpisode[];
}> {
  const html = await fetchWebHtml("/podcast/" + encodeURIComponent(pid));
  const nextData = extractNextData(html);
  const pageProps = nextData?.props?.pageProps || {};
  const podcast = pageProps.podcast as XyzPodcast | undefined;
  if (!podcast || !podcast.pid) {
    throw new Error("未在网页中找到对应的小宇宙播客");
  }
  const episodes = Array.isArray(podcast.episodes)
    ? podcast.episodes
    : Array.isArray(pageProps.episodes)
      ? (pageProps.episodes as XyzEpisode[])
      : [];
  return { podcast, episodes };
}

// ---------- Formatting & Media Helpers ----------

export function pickImageUrl(
  pic?: XyzPicture | { picture?: XyzPicture } | string | null,
): string {
  if (!pic) return "";
  if (typeof pic === "string") {
    const s = pic.trim();
    if (!s) return "";
    if (s.startsWith("//")) return "https:" + s;
    return s;
  }
  if (typeof pic === "object") {
    const maybeWrapped = pic as { picture?: XyzPicture };
    if (maybeWrapped.picture && typeof maybeWrapped.picture === "object") {
      return pickImageUrl(maybeWrapped.picture);
    }
    const p = pic as XyzPicture;
    const raw =
      p.picUrl ||
      p.largePicUrl ||
      p.middlePicUrl ||
      p.smallPicUrl ||
      p.thumbnailUrl ||
      "";
    const s = String(raw).trim();
    if (!s) return "";
    if (s.startsWith("//")) return "https:" + s;
    return s;
  }
  return "";
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  middot: "·",
  copy: "©",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
};

function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
    (full, entity: string) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const cp = parseInt(entity.slice(2), 16);
        if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff) {
          try {
            return String.fromCodePoint(cp);
          } catch {
            return full;
          }
        }
        return full;
      }
      if (entity.startsWith("#")) {
        const cp = parseInt(entity.slice(1), 10);
        if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff) {
          try {
            return String.fromCodePoint(cp);
          } catch {
            return full;
          }
        }
        return full;
      }
      const mapped = NAMED_HTML_ENTITIES[entity.toLowerCase()];
      return mapped !== undefined ? mapped : full;
    },
  );
}

export function stripShownotesHtml(html?: string | null): string {
  if (!html) return "";
  let s = String(html);
  s = s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  s = s.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<hr\s*\/?>/gi, "\n");
  s = s.replace(/<li\b[^>]*>/gi, "\n• ");
  s = s.replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr|section|article)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeHtmlEntities(s);
  s = s.replace(/\r\n?/g, "\n");
  s = s
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n");
  s = s.replace(/\n{3,}/g, "\n\n");
  return s.trim();
}

export function formatDuration(sec?: number | null): string {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec <= 0) return "";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${pad2(m)}:${pad2(s)}`;
  }
  return `${pad2(m)}:${pad2(s)}`;
}

export function formatTimeText(iso?: string | number | null): string {
  if (iso === undefined || iso === null || iso === "") return "";
  let tsMs = NaN;
  if (typeof iso === "number") {
    tsMs = iso < 1e12 ? iso * 1000 : iso;
  } else {
    const trimmed = String(iso).trim();
    if (!trimmed) return "";
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      tsMs = parsed;
    } else if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      tsMs = n < 1e12 ? n * 1000 : n;
    }
  }
  if (!Number.isFinite(tsMs) || tsMs <= 0) return "";

  const nowMs = host.nowMillis();
  const diffSec = Math.floor((nowMs - tsMs) / 1000);
  if (diffSec >= -60 && diffSec < 60) {
    return "刚刚";
  }
  if (diffSec >= 60 && diffSec < 3600) {
    return `${Math.floor(diffSec / 60)} 分钟前`;
  }
  if (diffSec >= 3600 && diffSec < 86400) {
    return `${Math.floor(diffSec / 3600)} 小时前`;
  }
  if (diffSec >= 86400 && diffSec < 7 * 86400) {
    return `${Math.floor(diffSec / 86400)} 天前`;
  }

  const offsetMs = 8 * 60 * 60 * 1000;
  const d = new Date(tsMs + offsetMs);
  const nowD = new Date(nowMs + offsetMs);
  const y = d.getUTCFullYear();
  const mo = pad2(d.getUTCMonth() + 1);
  const day = pad2(d.getUTCDate());
  if (y === nowD.getUTCFullYear()) {
    return `${mo}-${day}`;
  }
  return `${y}-${mo}-${day}`;
}

export function detectAudioUrlKind(
  url?: string | null,
  mimeType?: string | null,
): string {
  const cleanUrl = String(url || "")
    .trim()
    .split(/[?#]/)[0]
    .toLowerCase();
  if (cleanUrl.endsWith(".m4a") || cleanUrl.endsWith(".mp4")) return "m4a";
  if (cleanUrl.endsWith(".mp3")) return "mp3";
  if (cleanUrl.endsWith(".aac")) return "aac";
  if (cleanUrl.endsWith(".ogg") || cleanUrl.endsWith(".opus")) return "ogg";
  if (cleanUrl.endsWith(".flac")) return "flac";
  if (cleanUrl.endsWith(".m3u8")) return "hls";

  const mime = String(mimeType || "").trim().toLowerCase();
  if (mime.includes("m4a") || mime.includes("mp4")) return "m4a";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  if (mime.includes("aac")) return "aac";
  if (mime.includes("ogg") || mime.includes("opus")) return "ogg";
  if (mime.includes("flac")) return "flac";
  if (mime.includes("mpegurl") || mime.includes("hls")) return "hls";

  return "audio";
}
