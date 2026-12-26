// plugin.ts — 小宇宙（MyXiaoyuzhou）播客插件入口。
// 实现 MyDouyin 插件契约：homeFeed / browseCatalog / suggest / detail / episodes /
// resolveEpisode / resolvePlayable / comments / postComment / interact /
// reportPlayProgress / userProfile / authStatus / importCookie / logout /
// qrStart / qrPoll。

import type {
  XyzAuthState,
  XyzCategory,
  XyzComment,
  XyzEpisode,
  XyzPicture,
  XyzPlaybackProgress,
  XyzPodcast,
  XyzQRCreateResult,
  XyzQRPollResult,
  XyzTopList,
  XyzUser,
} from "./api";

import {
  authStatus as apiAuthStatus,
  createClap,
  detectAudioUrlKind,
  fetchAISummaryBrief,
  fetchCategories,
  fetchCategoryFeed,
  fetchCategoryPodcasts,
  fetchCommentThread,
  fetchDiscoveryEpisodeRecommend,
  fetchDiscoveryFeed,
  fetchEditorPick,
  fetchEpisode,
  fetchEpisodeVideoPlayback,
  fetchFavoriteEpisodes,
  fetchInbox,
  fetchPlaybackProgress,
  fetchPlayedEpisodes,
  fetchPodcast,
  fetchPodcastEpisodes,
  fetchPrimaryComments,
  fetchPrivateMedia,
  fetchRelatedEpisodes,
  fetchSubscriptions,
  fetchTopListDetail,
  fetchTopLists,
  fetchWebEpisode,
  fetchWebPodcast,
  formatDuration,
  formatTimeText,
  hasCredentials,
  importCookie as apiImportCookie,
  logout as apiLogout,
  markEpisodeFinished,
  markEpisodePlayed,
  pickImageUrl,
  postEpisodeComment,
  qrPoll as apiQrPoll,
  qrStart as apiQrStart,
  searchContent,
  searchPreset,
  searchSuggest,
  stripShownotesHtml,
  updateEpisodeLike,
  updateFavorite,
  updatePlaybackProgress,
  updateSubscription,
} from "./api";

declare const host: {
  nowMillis?(): number;
  randomHex?(n?: number): string;
  kvGet?(key: string): string | undefined;
  kvSet?(key: string, val: string | null | undefined): void;
  cacheGet?(key: string, reserve?: boolean): string;
  cacheSet?(key: string, val: string): void;
};

// ---------- MyDouyin Contract Types (aligned with internal/plugin/types.go) ----------

interface CatalogCard {
  id: string;
  work_id?: string;
  title: string;
  content_kind?: string;
  kind_label?: string;
  genres?: string[];
  actors?: string[];
  poster_url?: string;
  remarks?: string;
  description?: string;
  heat_value?: number;
  playable?: boolean;
  poster_aspect?: number;
  avatar_url?: string;
  author_id?: string;
  time_text?: string;
  progress_percent?: number;
  position_sec?: number;
  duration_sec?: number;
  watched?: boolean;
  meta_items?: string[];
}

interface FeedSection {
  id: string;
  type?: string;
  title: string;
  subtitle?: string;
  more?: string;
  card_aspect?: string;
  cards: CatalogCard[];
}

interface HomeFeed {
  sections: FeedSection[];
  next_cursor?: string;
  has_more?: boolean;
}

interface BrowseQuery {
  query?: string;
  kind?: string;
  genre?: string;
  area?: string;
  year?: string;
  sort?: string;
  page?: number;
  limit?: number;
  filters?: Record<string, string>;
}

interface BrowsePage {
  cards: CatalogCard[];
  page: number;
  has_more: boolean;
  card_aspect?: string;
}

interface Suggestion {
  label: string;
  subtitle?: string;
  variant_id?: string;
  playable?: boolean;
}

interface NoteSocial {
  author_id?: string;
  author_name?: string;
  author_avatar?: string;
  time_text?: string;
  likes?: number;
  collects?: number;
  comments?: number;
  views?: number;
  liked?: boolean;
  collected?: boolean;
  following?: boolean;
}

interface WorkDetail {
  card: CatalogCard;
  description?: string;
  follower_count?: number;
  current_episode_count?: number;
  total_episode_count?: number;
  episode_progress_text?: string;
  related?: CatalogCard[];
  social?: NoteSocial;
}

interface EpisodeItem {
  id: string;
  number: number;
  title: string;
  token: string;
  playback_count?: number;
  duration_sec?: number;
  position_sec?: number;
  progress_percent?: number;
  watched?: boolean;
}

interface EpisodePage {
  episodes: EpisodeItem[];
  offset: number;
  limit: number;
  total_count: number;
  has_more: boolean;
}

interface LineOption {
  id: string;
  provider_id: string;
  label: string;
  url: string;
  url_kind: string;
  backup_urls?: string[];
  resolve_required?: boolean;
  preference_weight?: number;
  quality?: string;
}

interface EpisodeResolve {
  episode_id: string;
  episode_token: string;
  display_name?: string;
  episode_number?: number;
  lines: LineOption[];
}

interface ResolvedStream {
  stream_url: string;
  url_kind: string;
  provider_id?: string;
  label?: string;
  headers?: Record<string, string>;
  episode_id?: string;
  episode_token?: string;
  display_name?: string;
  lines?: LineOption[];
  resume_position_sec?: number;
  duration_sec?: number;
}

interface CommentItem {
  id: string;
  author: string;
  avatar?: string;
  text: string;
  time_text?: string;
  location?: string;
  like_count?: number;
  liked?: boolean;
  reply_count?: number;
  pinned?: boolean;
  is_author?: boolean;
  images?: string[];
  author_id?: string;
  replies?: CommentReplyItem[];
  reply_cursor?: string;
  reply_has_more?: boolean;
}

interface CommentReplyItem extends CommentItem {
  reply_to?: string;
}

interface CommentsPage {
  comments: CommentItem[];
  cursor?: string;
  has_more?: boolean;
  root_id?: string;
  replies?: CommentReplyItem[];
  reply_cursor?: string;
  reply_has_more?: boolean;
}

interface PlayProgressEvent {
  event: string;
  work_id?: string;
  episode_id?: string;
  episode_token?: string;
  position_sec?: number;
  duration_sec?: number;
  paused?: boolean;
}

interface UserProfile {
  id: string;
  name: string;
  avatar?: string;
  avatar_square?: boolean;
  desc?: string;
  fans?: number;
  posts?: number;
  following?: boolean;
}

interface AuthInfo {
  signed_in: boolean;
  user_id?: string;
  nickname?: string;
  avatar?: string;
}

interface QRSessionStart {
  session_id: string;
  qr_url: string;
  expires_in_sec: number;
  poll_interval_sec?: number;
  hint?: string;
}

interface QRSessionPoll {
  status: string;
  message?: string;
  account?: string;
}

// ---------- Constants ----------

const LOGIN_PROMPT =
  "请先点击右上角「扫码登录」使用小宇宙 App 扫码登录后浏览推荐与订阅（未登录可直接粘贴 xiaoyuzhoufm.com 链接收听）";
const DEFAULT_TOPLIST_CATEGORY = "HOT_EPISODES_IN_24_HOURS";
const DEFAULT_CATEGORY_ID = "63c76a8924b1622727bd321b";
const MAX_CACHE_ENTRIES = 200;
const EPOCH_KV_KEY = "__xyz_cache_epoch";

const TOPLIST_LABELS: Record<string, string> = {
  HOT_EPISODES_IN_24_HOURS: "最热榜",
  SKYROCKET_EPISODES: "锋芒榜",
  NEW_STAR_EPISODES: "新星榜",
};

// ---------- In-memory Caches (capped at 200, synced across pooled workers) ----------

const episodeCache = new Map<string, XyzEpisode>();
const podcastCache = new Map<string, XyzPodcast>();
const cursorStore = new Map<string, string>();
let localCacheEpoch = "";

function syncCacheEpoch(): void {
  if (typeof host === "undefined" || typeof host.kvGet !== "function") return;
  const epoch = host.kvGet(EPOCH_KV_KEY) || "";
  if (epoch !== localCacheEpoch) {
    episodeCache.clear();
    podcastCache.clear();
    cursorStore.clear();
    localCacheEpoch = epoch;
  }
}

function clearCaches(): void {
  episodeCache.clear();
  podcastCache.clear();
  cursorStore.clear();
  if (typeof host !== "undefined") {
    const nextEpoch =
      typeof host.randomHex === "function" ? host.randomHex(8) : String(Date.now());
    localCacheEpoch = nextEpoch;
    if (typeof host.kvSet === "function") {
      try {
        host.kvSet(EPOCH_KV_KEY, nextEpoch);
      } catch {
        // ignore
      }
    }
    if (typeof host.cacheSet === "function") {
      try {
        host.cacheSet("", "");
      } catch {
        // ignore
      }
    }
  }
}

function lruSet<V>(map: Map<string, V>, key: string, value: V): void {
  if (!key) return;
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

function hostCacheGet(key: string): string {
  if (typeof host === "undefined" || typeof host.cacheGet !== "function") return "";
  try {
    return host.cacheGet(key) || "";
  } catch {
    return "";
  }
}

function hostCacheSet(key: string, val: string): void {
  if (typeof host === "undefined" || typeof host.cacheSet !== "function") return;
  try {
    host.cacheSet(key, val);
  } catch {
    // ignore
  }
}

function putEpisodeCache(ep: XyzEpisode | null | undefined): void {
  if (!ep || typeof ep !== "object") return;
  syncCacheEpoch();
  const eid = str((ep as any).eid);
  if (!eid) return;
  const prev = episodeCache.get(eid);
  const merged: XyzEpisode = prev ? { ...prev, ...ep } : ep;
  if (!merged.podcast && prev?.podcast) merged.podcast = prev.podcast;
  if (!merged.pid && merged.podcast?.pid) merged.pid = merged.podcast.pid;
  lruSet(episodeCache, eid, merged);
  if (merged.podcast && str((merged.podcast as any).pid)) {
    putPodcastCache(merged.podcast);
  }
  hostCacheSet("xyz_ep:" + eid, JSON.stringify(merged));
}

function getEpisodeCache(eid: string): XyzEpisode | null {
  if (!eid) return null;
  syncCacheEpoch();
  const hit = episodeCache.get(eid);
  if (hit) return hit;
  const raw = hostCacheGet("xyz_ep:" + eid);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as XyzEpisode;
    if (parsed && str((parsed as any).eid)) {
      lruSet(episodeCache, eid, parsed);
      return parsed;
    }
  } catch {
    // ignore corrupt entry
  }
  return null;
}

function putPodcastCache(pod: XyzPodcast | null | undefined): void {
  if (!pod || typeof pod !== "object") return;
  syncCacheEpoch();
  const pid = str((pod as any).pid);
  if (!pid) return;
  const prev = podcastCache.get(pid);
  const merged: XyzPodcast = prev ? { ...prev, ...pod } : pod;
  lruSet(podcastCache, pid, merged);
  hostCacheSet("xyz_pod:" + pid, JSON.stringify(merged));
}

function getPodcastCache(pid: string): XyzPodcast | null {
  if (!pid) return null;
  syncCacheEpoch();
  const hit = podcastCache.get(pid);
  if (hit) return hit;
  const raw = hostCacheGet("xyz_pod:" + pid);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as XyzPodcast;
    if (parsed && str((parsed as any).pid)) {
      lruSet(podcastCache, pid, parsed);
      return parsed;
    }
  } catch {
    // ignore corrupt entry
  }
  return null;
}

function setStoredCursor(key: string, loadMoreKey: unknown): void {
  if (!key || !hasLoadMoreKey(loadMoreKey)) return;
  syncCacheEpoch();
  const encoded = encodeCursorValue(loadMoreKey);
  if (!encoded) return;
  lruSet(cursorStore, key, encoded);
  hostCacheSet("xyz_cur:" + key, encoded);
}

function getStoredCursor(key: string): unknown {
  if (!key) return undefined;
  syncCacheEpoch();
  let encoded = cursorStore.get(key);
  if (!encoded) {
    encoded = hostCacheGet("xyz_cur:" + key);
    if (encoded) lruSet(cursorStore, key, encoded);
  }
  return encoded ? parseCursorValue(encoded) : undefined;
}

// ---------- Utility Helpers ----------

function str(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return "";
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function hostNow(): number {
  if (typeof host !== "undefined" && typeof host.nowMillis === "function") {
    return host.nowMillis();
  }
  return Date.now();
}

function formatCount(n: number): string {
  if (!n || n <= 0) return "";
  if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, "") + " 亿";
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + " 万";
  return String(Math.floor(n));
}

function pickPic(pic: unknown): string {
  if (!pic) return "";
  if (typeof pic === "string") return pic.trim();
  if (typeof pic === "object") {
    const p = pic as any;
    if (p.picture && typeof p.picture === "object") {
      return pickImageUrl(p.picture as XyzPicture) || "";
    }
    return pickImageUrl(p as XyzPicture) || "";
  }
  return "";
}

function pickUserAvatar(user?: XyzUser | null): string {
  if (!user || typeof user !== "object") return "";
  const u = user as any;
  return pickPic(u.avatar?.picture || u.avatar || u.image);
}

function hasLoadMoreKey(k: unknown): boolean {
  if (k === null || k === undefined) return false;
  if (typeof k === "string") return k.trim().length > 0;
  if (typeof k === "number") return Number.isFinite(k);
  if (typeof k === "object") return Object.keys(k as Record<string, unknown>).length > 0;
  return false;
}

function encodeCursorValue(k: unknown): string {
  if (!hasLoadMoreKey(k)) return "";
  try {
    return JSON.stringify(k);
  } catch {
    return typeof k === "string" ? k : "";
  }
}

function parseCursorValue(raw: string | undefined): unknown {
  const s = str(raw);
  if (!s) return undefined;
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

function isAuthError(err: unknown): boolean {
  if (!err) return false;
  const anyErr = err as any;
  if (num(anyErr.status) === 401 || num(anyErr.statusCode) === 401) return true;
  const msg = String(anyErr.message || err).toLowerCase();
  return (
    msg.includes("401") ||
    msg.includes("unauthorized") ||
    msg.includes("not authenticated") ||
    msg.includes("token expired") ||
    msg.includes("请先登录") ||
    msg.includes("扫码登录")
  );
}

function wrapAuthError(err: unknown): Error {
  if (isAuthError(err)) return new Error(LOGIN_PROMPT);
  return err instanceof Error ? err : new Error(String(err));
}

function requireSignedIn(): void {
  if (!hasCredentials()) {
    throw new Error(LOGIN_PROMPT);
  }
}

function extractPaged<T = any>(res: any): { items: T[]; loadMoreKey: unknown } {
  if (!res) return { items: [], loadMoreKey: undefined };
  if (Array.isArray(res)) return { items: res as T[], loadMoreKey: undefined };
  const loadMoreKey =
    res.loadMoreKey ??
    res.load_more_key ??
    res.nextCursor ??
    res.data?.loadMoreKey ??
    undefined;
  const items = Array.isArray(res.data)
    ? res.data
    : Array.isArray(res.items)
      ? res.items
      : Array.isArray(res.episodes)
        ? res.episodes
        : Array.isArray(res.podcasts)
          ? res.podcasts
          : Array.isArray(res.comments)
            ? res.comments
            : Array.isArray(res.picks)
              ? res.picks
              : Array.isArray(res.list)
                ? res.list
                : Array.isArray(res.target)
                  ? res.target
                  : Array.isArray(res.data?.items)
                    ? res.data.items
                    : Array.isArray(res.data?.target)
                      ? res.data.target
                      : Array.isArray(res.data?.picks)
                        ? res.data.picks
                        : Array.isArray(res.data?.episodes)
                          ? res.data.episodes
                          : Array.isArray(res.data?.podcasts)
                            ? res.data.podcasts
                            : [];
  return { items: items as T[], loadMoreKey };
}

function unwrapEpisode(raw: any): XyzEpisode | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate =
    str(raw.eid)
      ? raw
      : raw.episode && typeof raw.episode === "object"
        ? raw.episode
        : raw.item && typeof raw.item === "object" && str(raw.item.eid)
          ? raw.item
          : raw.data && typeof raw.data === "object" && str(raw.data.eid)
            ? raw.data
            : null;
  if (!candidate || !str(candidate.eid)) return null;
  return candidate as XyzEpisode;
}

function unwrapPodcast(raw: any): XyzPodcast | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate =
    str(raw.pid) && !str(raw.eid)
      ? raw
      : raw.podcast && typeof raw.podcast === "object" && str(raw.podcast.pid)
        ? raw.podcast
        : raw.item && typeof raw.item === "object" && str(raw.item.pid) && !str(raw.item.eid)
          ? raw.item
          : raw.data && typeof raw.data === "object" && str(raw.data.pid)
            ? raw.data
            : null;
  if (!candidate || !str(candidate.pid)) return null;
  return candidate as XyzPodcast;
}

// ---------- Target ID & URL Parsing ----------

type ParsedTargetKind = "ep" | "pod" | "bare";

interface ParsedTarget {
  kind: ParsedTargetKind;
  id: string;
  pid?: string;
}

function parseTargetId(raw: string): ParsedTarget {
  const text = str(raw);
  if (!text) return { kind: "bare", id: "" };

  // Full Xiaoyuzhou URLs
  let m = /xiaoyuzhoufm\.com\/episode\/([^/?#\s]+)/i.exec(text);
  if (m) return { kind: "ep", id: m[1] };

  m = /xiaoyuzhoufm\.com\/podcast\/([^/?#\s]+)/i.exec(text);
  if (m) return { kind: "pod", id: m[1] };

  if (/xiaoyuzhoufm\.com/i.test(text)) {
    try {
      const u = new URL(text.startsWith("http") ? text : "https://" + text);
      const qEid = str(u.searchParams.get("eid"));
      if (qEid) return { kind: "ep", id: qEid };
      const qPid = str(u.searchParams.get("pid"));
      if (qPid) return { kind: "pod", id: qPid };
      const qId = str(u.searchParams.get("id"));
      if (qId) return parseTargetId(qId);
    } catch {
      // ignore invalid URL
    }
  }

  // Prefixed IDs
  m = /^user:pod:([^:]+)(?::.*)?$/i.exec(text);
  if (m) return { kind: "pod", id: m[1] };

  m = /^user:([^:]+)(?::.*)?$/i.exec(text);
  if (m) return { kind: "pod", id: m[1] };

  m = /^ep:([^:]+)(?::([^:]+))?$/i.exec(text);
  if (m) return { kind: "ep", id: m[1], pid: str(m[2]) || undefined };

  m = /^pod:([^:]+)(?::.*)?$/i.exec(text);
  if (m) return { kind: "pod", id: m[1] };

  // Bare ID: check cache hints before treating as ambiguous bare ID
  if (getEpisodeCache(text)) return { kind: "ep", id: text };
  if (getPodcastCache(text)) return { kind: "pod", id: text };
  return { kind: "bare", id: text };
}

// ---------- Card & Progress Mappers ----------

function extractProgressMap(raw: any): Map<string, XyzPlaybackProgress> {
  const map = new Map<string, XyzPlaybackProgress>();
  if (!raw) return map;
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw.data)
      ? raw.data
      : Array.isArray(raw.items)
        ? raw.items
        : null;
  if (list) {
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const eid = str((item as any).eid);
      if (eid) map.set(eid, item as XyzPlaybackProgress);
    }
    return map;
  }
  if (typeof raw === "object") {
    for (const [k, v] of Object.entries(raw)) {
      if (v && typeof v === "object") {
        const eid = str((v as any).eid || k);
        if (eid) map.set(eid, v as XyzPlaybackProgress);
      }
    }
  }
  return map;
}

function progressSeconds(prog?: XyzPlaybackProgress | null): number {
  if (!prog || typeof prog !== "object") return 0;
  const p = prog as any;
  return Math.max(0, num(p.progress ?? p.progressSec ?? p.position ?? p.positionSec));
}

function isNearEnd(posSec: number, durSec: number): boolean {
  return durSec > 0 && posSec >= durSec - Math.max(5, durSec * 0.05);
}

function episodeToCard(
  ep: XyzEpisode,
  opts?: { pickNote?: string; rank?: number; progress?: XyzPlaybackProgress },
): CatalogCard {
  putEpisodeCache(ep);
  const anyEp = ep as any;
  const eid = str(anyEp.eid);
  const pid = str(anyEp.pid || anyEp.podcast?.pid);
  const podTitle = str(anyEp.podcast?.title);
  const podAuthor = str(anyEp.podcast?.author);
  const cover = pickPic(anyEp.image) || pickPic(anyEp.podcast?.image);
  const durSec = Math.max(0, num(anyEp.duration));
  const durText = durSec > 0 ? formatDuration(durSec) : "";
  const timeText = formatTimeText(anyEp.pubDate);
  const playCount = num(anyEp.playCount);
  const clapCount = num(anyEp.clapCount);
  const pickNote = str(opts?.pickNote);

  const posSec = progressSeconds(opts?.progress);
  const watched = Boolean(anyEp.isFinished || (posSec > 0 && isNearEnd(posSec, durSec)));
  const pct =
    durSec > 0 && posSec > 0
      ? Math.min(100, Math.round((posSec / durSec) * 1000) / 10)
      : watched
        ? 100
        : 0;

  const remarksParts: string[] = [];
  if (opts?.rank && opts.rank > 0) remarksParts.push("#" + opts.rank);
  if (podTitle) remarksParts.push(podTitle);
  if (durText) remarksParts.push(durText);
  if (!podTitle && playCount > 0) remarksParts.push(formatCount(playCount) + " 播放");
  if (pickNote) {
    const shortPick = pickNote.length > 36 ? pickNote.slice(0, 36) + "…" : pickNote;
    remarksParts.push(shortPick);
  }

  const plainBody = stripShownotesHtml(anyEp.description || anyEp.shownotes || "");
  const excerpt = plainBody.length > 240 ? plainBody.slice(0, 240) + "…" : plainBody;
  const description = pickNote
    ? excerpt
      ? pickNote + "\n" + excerpt
      : pickNote
    : excerpt;

  const metaItems: string[] = [];
  if (durText) metaItems.push(durText);
  if (playCount > 0) metaItems.push(formatCount(playCount) + " 播放");
  if (timeText) metaItems.push(timeText);

  return {
    id: "ep:" + eid,
    work_id: "ep:" + eid,
    title: str(anyEp.title) || eid,
    content_kind: "podcast",
    kind_label: "单集",
    poster_url: cover || undefined,
    poster_aspect: 1,
    remarks: remarksParts.join(" · ") || undefined,
    description: description || undefined,
    actors: podTitle ? [podTitle] : podAuthor ? [podAuthor] : undefined,
    avatar_url: pickPic(anyEp.podcast?.image) || undefined,
    author_id: pid ? "pod:" + pid : undefined,
    time_text: timeText || undefined,
    heat_value: playCount || clapCount || undefined,
    duration_sec: durSec > 0 ? durSec : undefined,
    position_sec: posSec > 0 ? posSec : undefined,
    progress_percent: pct > 0 ? pct : undefined,
    watched: watched || undefined,
    playable: true,
    meta_items: metaItems.length > 0 ? metaItems : undefined,
  };
}

function podcastToCard(pod: XyzPodcast): CatalogCard {
  putPodcastCache(pod);
  const anyPod = pod as any;
  const pid = str(anyPod.pid);
  const cover = pickPic(anyPod.image);
  const subCount = num(anyPod.subscriptionCount);
  const epCount = num(anyPod.episodeCount);
  let author = str(anyPod.author);
  if (!author && Array.isArray(anyPod.podcasters) && anyPod.podcasters.length > 0) {
    author = str(anyPod.podcasters[0]?.nickname);
  }

  const remarksParts: string[] = [];
  if (author) remarksParts.push(author);
  if (epCount > 0) remarksParts.push(epCount + " 期");
  if (subCount > 0) remarksParts.push(formatCount(subCount) + " 订阅");

  const genres: string[] = [];
  if (Array.isArray(anyPod.topicLabels)) {
    for (const label of anyPod.topicLabels) {
      const name = typeof label === "string" ? str(label) : str(label?.name);
      if (name && !genres.includes(name)) genres.push(name);
      if (genres.length >= 4) break;
    }
  }

  const desc = stripShownotesHtml(anyPod.brief || anyPod.description || "");
  return {
    id: "pod:" + pid,
    work_id: "pod:" + pid,
    title: str(anyPod.title) || pid,
    content_kind: "podcast",
    kind_label: "播客",
    genres: genres.length > 0 ? genres : undefined,
    actors: author ? [author] : undefined,
    poster_url: cover || undefined,
    poster_aspect: 1,
    remarks: remarksParts.join(" · ") || undefined,
    description: desc.length > 240 ? desc.slice(0, 240) + "…" : desc || undefined,
    avatar_url: cover || undefined,
    author_id: "pod:" + pid,
    time_text: formatTimeText(anyPod.latestEpisodePubDate) || undefined,
    heat_value: subCount || undefined,
    playable: true,
  };
}

function deduplicateCards(cards: CatalogCard[]): CatalogCard[] {
  const seen = new Set<string>();
  const out: CatalogCard[] = [];
  for (const c of cards) {
    if (!c || !c.id || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

function extractPickNote(entry: any): string {
  if (!entry || typeof entry !== "object") return "";
  return stripShownotesHtml(
    str(
      entry.comment?.text ||
        entry.commentText ||
        entry.pickReason ||
        entry.recommendReason ||
        entry.reason ||
        (typeof entry.comment === "string" ? entry.comment : ""),
    ),
  );
}

function extractEditorPickCards(raw: any): CatalogCard[] {
  const cards: CatalogCard[] = [];
  const collectPickEntry = (entry: any) => {
    if (!entry || typeof entry !== "object") return;
    if (Array.isArray(entry.picks)) {
      for (const p of entry.picks) collectPickEntry(p);
      return;
    }
    const ep = unwrapEpisode(entry);
    if (!ep) return;
    cards.push(episodeToCard(ep, { pickNote: extractPickNote(entry) }));
  };

  if (Array.isArray(raw)) {
    for (const item of raw) collectPickEntry(item);
  } else if (raw && typeof raw === "object") {
    const paged = extractPaged(raw);
    for (const item of paged.items) collectPickEntry(item);
  }
  return deduplicateCards(cards);
}

function extractEpisodeCardsFromAny(list: any[], ranked = false): CatalogCard[] {
  const cards: CatalogCard[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const ep = unwrapEpisode(item);
    if (!ep) continue;
    const note = extractPickNote(item);
    cards.push(
      episodeToCard(ep, {
        pickNote: note || undefined,
        rank: ranked ? i + 1 : undefined,
      }),
    );
  }
  return deduplicateCards(cards);
}

// ---------- Home Feed ----------

export async function homeFeed(cursor: string): Promise<HomeFeed> {
  requireSignedIn();

  const rawCursor = str(cursor);
  if (rawCursor) {
    let parsed: { kind?: string; key?: unknown } = {};
    try {
      const obj = JSON.parse(rawCursor);
      if (obj && typeof obj === "object" && !Array.isArray(obj) && ("kind" in obj || "key" in obj)) {
        parsed = obj as { kind?: string; key?: unknown };
      } else {
        parsed = { kind: "rec", key: obj };
      }
    } catch {
      parsed = { kind: "rec", key: rawCursor };
    }

    try {
      if (parsed.kind === "pick") {
        const pickResp = await fetchEditorPick(parsed.key);
        const cards = extractEditorPickCards(pickResp);
        const nextKey = extractPaged(pickResp).loadMoreKey;
        const nextCursor = hasLoadMoreKey(nextKey)
          ? JSON.stringify({ kind: "pick", key: nextKey })
          : "";
        return {
          sections: cards.length > 0 ? [{ id: "more_recommend", title: "更多推荐", card_aspect: "1:1", cards }] : [],
          next_cursor: nextCursor || undefined,
          has_more: Boolean(nextCursor) && cards.length > 0,
        };
      }

      const recResp = await fetchDiscoveryEpisodeRecommend(parsed.key);
      const paged = extractPaged(recResp);
      const cards = extractEpisodeCardsFromAny(paged.items);
      const nextCursor = hasLoadMoreKey(paged.loadMoreKey)
        ? JSON.stringify({ kind: "rec", key: paged.loadMoreKey })
        : "";
      return {
        sections: cards.length > 0 ? [{ id: "more_recommend", title: "更多推荐", card_aspect: "1:1", cards }] : [],
        next_cursor: nextCursor || undefined,
        has_more: Boolean(nextCursor) && cards.length > 0,
      };
    } catch (err) {
      throw wrapAuthError(err);
    }
  }

  const [discRes, pickRes, topRes] = await Promise.allSettled([
    fetchDiscoveryFeed(),
    fetchEditorPick(),
    fetchTopLists(),
  ]);

  if (
    discRes.status === "rejected" &&
    pickRes.status === "rejected" &&
    topRes.status === "rejected"
  ) {
    throw wrapAuthError(discRes.reason || pickRes.reason || topRes.reason);
  }

  const sections: FeedSection[] = [];
  let recCards: CatalogCard[] = [];
  let discPickCards: CatalogCard[] = [];
  let recLoadMoreKey: unknown = undefined;
  let pickLoadMoreKey: unknown = undefined;

  if (discRes.status === "fulfilled" && discRes.value) {
    const discPaged = extractPaged(discRes.value);
    if (hasLoadMoreKey(discPaged.loadMoreKey)) {
      recLoadMoreKey = discPaged.loadMoreKey;
    }
    const fallbackEpisodes: any[] = [];
    for (const mod of discPaged.items) {
      if (!mod || typeof mod !== "object") continue;
      const modType = str((mod as any).type).toUpperCase();
      const modData = (mod as any).data;
      if (modType.startsWith("DISCOVERY_EPISODE_RECOMMEND")) {
        const targets = Array.isArray(modData?.target)
          ? modData.target
          : Array.isArray((mod as any).target)
            ? (mod as any).target
            : Array.isArray(modData?.episodes)
              ? modData.episodes
              : Array.isArray(modData?.items)
                ? modData.items
                : Array.isArray(modData)
                  ? modData
                  : [];
        recCards.push(...extractEpisodeCardsFromAny(targets));
        const modKey = modData?.loadMoreKey ?? (mod as any).loadMoreKey;
        if (hasLoadMoreKey(modKey)) recLoadMoreKey = modKey;
      } else if (modType.startsWith("EDITOR_PICK")) {
        discPickCards.push(...extractEditorPickCards(modData || mod));
        const modKey = modData?.loadMoreKey ?? (mod as any).loadMoreKey;
        if (hasLoadMoreKey(modKey)) pickLoadMoreKey = modKey;
      } else {
        const maybeTargets = Array.isArray(modData?.target)
          ? modData.target
          : Array.isArray(modData?.episodes)
            ? modData.episodes
            : [];
        if (maybeTargets.length > 0) fallbackEpisodes.push(...maybeTargets);
      }
    }
    if (recCards.length === 0 && fallbackEpisodes.length > 0) {
      recCards = extractEpisodeCardsFromAny(fallbackEpisodes);
    }
    recCards = deduplicateCards(recCards);
  }

  let apiPickCards: CatalogCard[] = [];
  if (pickRes.status === "fulfilled" && pickRes.value) {
    apiPickCards = extractEditorPickCards(pickRes.value);
    const pk = extractPaged(pickRes.value).loadMoreKey;
    if (hasLoadMoreKey(pk)) pickLoadMoreKey = pk;
  }
  const editorPickCards = deduplicateCards([...discPickCards, ...apiPickCards]);

  if (recCards.length > 0) {
    sections.push({
      id: "recommend",
      title: "为你推荐",
      subtitle: "根据你的收听偏好精选单集",
      card_aspect: "1:1",
      cards: recCards,
    });
  }

  if (editorPickCards.length > 0) {
    sections.push({
      id: "editor_pick",
      title: "编辑精选",
      subtitle: "小宇宙编辑部每日推荐好单集",
      card_aspect: "1:1",
      cards: editorPickCards,
    });
  }

  if (topRes.status === "fulfilled" && topRes.value) {
    const rawLists: XyzTopList[] = Array.isArray(topRes.value)
      ? (topRes.value as XyzTopList[])
      : (extractPaged<XyzTopList>(topRes.value).items || []);
    for (const tl of rawLists) {
      if (!tl || typeof tl !== "object") continue;
      const anyTl = tl as any;
      const category = str(anyTl.category);
      const title = str(anyTl.name || anyTl.title) || TOPLIST_LABELS[category] || category || "排行榜";
      const subtitle = str(anyTl.description || anyTl.subtitle);
      const rawItems = Array.isArray(anyTl.items) ? anyTl.items : [];
      const cards = extractEpisodeCardsFromAny(rawItems, true);
      if (cards.length === 0) continue;
      sections.push({
        id: "toplist_" + (category || title).toLowerCase(),
        type: "ranking",
        title,
        subtitle: subtitle || undefined,
        more: category ? "toplist:" + category : undefined,
        card_aspect: "1:1",
        cards,
      });
    }
  }

  let nextCursor = "";
  if (hasLoadMoreKey(recLoadMoreKey)) {
    nextCursor = JSON.stringify({ kind: "rec", key: recLoadMoreKey });
  } else if (hasLoadMoreKey(pickLoadMoreKey)) {
    nextCursor = JSON.stringify({ kind: "pick", key: pickLoadMoreKey });
  }

  return {
    sections,
    next_cursor: nextCursor || undefined,
    has_more: Boolean(nextCursor),
  };
}

// ---------- Browse Catalog & Search ----------

async function resolveCategoryId(raw: string): Promise<string> {
  const v = str(raw);
  if (!v) return DEFAULT_CATEGORY_ID;
  if (/^[0-9a-fA-F]{24}$/.test(v)) return v;
  try {
    const rawCats = await fetchCategories();
    const list: XyzCategory[] = Array.isArray(rawCats)
      ? (rawCats as XyzCategory[])
      : extractPaged<XyzCategory>(rawCats).items;
    const match = list.find((c: any) => {
      const id = str(c?.id);
      const name = str(c?.name || c?.title);
      return id === v || name === v;
    });
    if (match && str((match as any).id)) return str((match as any).id);
  } catch {
    // fallback to raw value
  }
  return v;
}

async function browseTopList(category: string, page: number): Promise<BrowsePage> {
  requireSignedIn();
  if (page > 1) return { cards: [], page, has_more: false, card_aspect: "1:1" };
  try {
    const detailRes: any = await fetchTopListDetail(category || DEFAULT_TOPLIST_CATEGORY);
    const tl = detailRes?.data && !Array.isArray(detailRes.data) ? detailRes.data : detailRes;
    const rawItems = Array.isArray(tl?.items)
      ? tl.items
      : Array.isArray(detailRes?.data)
        ? detailRes.data
        : [];
    const cards = extractEpisodeCardsFromAny(rawItems, true);
    return { cards, page: 1, has_more: false, card_aspect: "1:1" };
  } catch (err) {
    throw wrapAuthError(err);
  }
}

async function browsePodcastEpisodesList(
  pid: string,
  page: number,
  limit: number,
): Promise<BrowsePage> {
  if (!pid) return { cards: [], page, has_more: false, card_aspect: "1:1" };

  if (hasCredentials()) {
    const scope = "pod_eps:" + pid;
    const loadMoreKey = page > 1 ? getStoredCursor(scope + ":" + page) : undefined;
    if (page > 1 && !hasLoadMoreKey(loadMoreKey)) {
      return { cards: [], page, has_more: false, card_aspect: "1:1" };
    }
    try {
      const res = await fetchPodcastEpisodes(pid, "desc", loadMoreKey, limit);
      const paged = extractPaged(res);
      const cachedPod = getPodcastCache(pid);
      const cards = paged.items
        .map((it) => unwrapEpisode(it))
        .filter((ep): ep is XyzEpisode => ep !== null)
        .map((ep) => {
          const enriched: XyzEpisode = {
            ...ep,
            pid: str((ep as any).pid) || pid,
            podcast: ep.podcast || cachedPod || undefined,
          };
          return episodeToCard(enriched);
        });
      const hasMore = hasLoadMoreKey(paged.loadMoreKey) && cards.length > 0;
      if (hasMore) setStoredCursor(scope + ":" + (page + 1), paged.loadMoreKey);
      return { cards: deduplicateCards(cards), page, has_more: hasMore, card_aspect: "1:1" };
    } catch (err) {
      if (!isAuthError(err)) throw err;
      // Fall through to guest SSR when credentials expired
    }
  }

  const web = await fetchWebPodcast(pid);
  if (web?.podcast) putPodcastCache(web.podcast);
  const allEps: XyzEpisode[] = Array.isArray(web?.episodes)
    ? web.episodes
    : Array.isArray((web?.podcast as any)?.episodes)
      ? (web.podcast as any).episodes
      : [];
  const start = (page - 1) * limit;
  const slice = allEps.slice(start, start + limit);
  const cards = slice
    .map((ep) => {
      const enriched: XyzEpisode = {
        ...ep,
        pid: str((ep as any).pid) || pid,
        podcast: ep.podcast || web?.podcast || undefined,
      };
      return episodeToCard(enriched);
    });
  return {
    cards: deduplicateCards(cards),
    page,
    has_more: start + slice.length < allEps.length,
    card_aspect: "1:1",
  };
}

export async function browseCatalog(q: BrowseQuery): Promise<BrowsePage> {
  const page = Math.max(1, Math.trunc(num(q?.page) || 1));
  const limit = Math.max(1, Math.min(50, Math.trunc(num(q?.limit) || 25)));
  const filters = q?.filters || {};
  const list = str(filters.list);
  const query = str(q?.query);

  // 1. Explicit list targets ("user:<pid>:<token>", "pod:<pid>", "toplist:<cat>", "cat:<id>")
  if (list) {
    if (list.startsWith("user:") || list.startsWith("pod:")) {
      const parsed = parseTargetId(list);
      return browsePodcastEpisodesList(parsed.id, page, limit);
    }
    if (list.startsWith("toplist:")) {
      const category = list.slice("toplist:".length).trim() || DEFAULT_TOPLIST_CATEGORY;
      return browseTopList(category, page);
    }
    if (list.startsWith("cat:")) {
      requireSignedIn();
      const catId = await resolveCategoryId(list.slice("cat:".length));
      const scope = "cat_feed:" + catId;
      const loadMoreKey = page > 1 ? getStoredCursor(scope + ":" + page) : undefined;
      if (page > 1 && !hasLoadMoreKey(loadMoreKey)) {
        return { cards: [], page, has_more: false, card_aspect: "1:1" };
      }
      try {
        const res = await fetchCategoryFeed(catId, loadMoreKey);
        const paged = extractPaged(res);
        const cards = extractEpisodeCardsFromAny(paged.items);
        const hasMore = hasLoadMoreKey(paged.loadMoreKey) && cards.length > 0;
        if (hasMore) setStoredCursor(scope + ":" + (page + 1), paged.loadMoreKey);
        return { cards, page, has_more: hasMore, card_aspect: "1:1" };
      } catch (err) {
        throw wrapAuthError(err);
      }
    }
  }

  // 2. Keyword search
  if (query) {
    requireSignedIn();
    const rawType = str(filters.type || q?.kind).toUpperCase();
    const searchType =
      rawType === "EPISODE" || rawType === "PODCAST" ? rawType : "ALL";
    const scope = "search:" + searchType + ":" + query;
    const loadMoreKey = page > 1 ? getStoredCursor(scope + ":" + page) : undefined;
    if (page > 1 && !hasLoadMoreKey(loadMoreKey)) {
      return { cards: [], page, has_more: false, card_aspect: "1:1" };
    }
    try {
      const res = await searchContent(query, searchType, loadMoreKey, limit);
      const paged = extractPaged(res);
      const cards: CatalogCard[] = [];
      for (const item of paged.items) {
        if (!item || typeof item !== "object") continue;
        const itemType = str((item as any).type).toUpperCase();
        if (itemType === "EPISODE") {
          const ep = unwrapEpisode(item);
          if (ep) cards.push(episodeToCard(ep));
        } else if (itemType === "PODCAST") {
          const pod = unwrapPodcast(item);
          if (pod) cards.push(podcastToCard(pod));
        } else if (!itemType) {
          const ep = unwrapEpisode(item);
          if (ep) {
            cards.push(episodeToCard(ep));
          } else {
            const pod = unwrapPodcast(item);
            if (pod) cards.push(podcastToCard(pod));
          }
        }
        // Unsupported banner/topic/user entries are skipped cleanly.
      }
      const deduped = deduplicateCards(cards);
      const hasMore = hasLoadMoreKey(paged.loadMoreKey) && deduped.length > 0;
      if (hasMore) setStoredCursor(scope + ":" + (page + 1), paged.loadMoreKey);
      return { cards: deduped, page, has_more: hasMore, card_aspect: "1:1" };
    } catch (err) {
      throw wrapAuthError(err);
    }
  }

  // 3. Channels
  requireSignedIn();
  const channel = str(filters.channel || q?.kind).toLowerCase();

  try {
    if (channel === "inbox") {
      const scope = "inbox";
      const loadMoreKey = page > 1 ? getStoredCursor(scope + ":" + page) : undefined;
      if (page > 1 && !hasLoadMoreKey(loadMoreKey)) {
        return { cards: [], page, has_more: false, card_aspect: "1:1" };
      }
      const res = await fetchInbox(loadMoreKey, limit);
      const paged = extractPaged(res);
      const cards = extractEpisodeCardsFromAny(paged.items);
      const hasMore = hasLoadMoreKey(paged.loadMoreKey) && cards.length > 0;
      if (hasMore) setStoredCursor(scope + ":" + (page + 1), paged.loadMoreKey);
      return { cards, page, has_more: hasMore, card_aspect: "1:1" };
    }

    if (channel === "subscriptions") {
      const sortBy = str(filters.sort || q?.sort) || "latestEpisodePubDate";
      const scope = "subscriptions:" + sortBy;
      const loadMoreKey = page > 1 ? getStoredCursor(scope + ":" + page) : undefined;
      if (page > 1 && !hasLoadMoreKey(loadMoreKey)) {
        return { cards: [], page, has_more: false, card_aspect: "1:1" };
      }
      const res = await fetchSubscriptions(sortBy, "desc", loadMoreKey, limit);
      const paged = extractPaged(res);
      const cards: CatalogCard[] = [];
      for (const item of paged.items) {
        const pod = unwrapPodcast(item);
        if (pod) cards.push(podcastToCard(pod));
      }
      const deduped = deduplicateCards(cards);
      const hasMore = hasLoadMoreKey(paged.loadMoreKey) && deduped.length > 0;
      if (hasMore) setStoredCursor(scope + ":" + (page + 1), paged.loadMoreKey);
      return { cards: deduped, page, has_more: hasMore, card_aspect: "1:1" };
    }

    if (channel === "toplist") {
      const category = str(filters.category) || DEFAULT_TOPLIST_CATEGORY;
      return browseTopList(category, page);
    }

    if (channel === "category") {
      const categoryId = await resolveCategoryId(filters.category || q?.genre || DEFAULT_CATEGORY_ID);
      const tab = str(filters.tab).toUpperCase();
      if (tab === "ALL" || tab === "HOT") {
        const scope = "cat_pod:" + categoryId + ":" + tab;
        const loadMoreKey = page > 1 ? getStoredCursor(scope + ":" + page) : undefined;
        if (page > 1 && !hasLoadMoreKey(loadMoreKey)) {
          return { cards: [], page, has_more: false, card_aspect: "1:1" };
        }
        const res = await fetchCategoryPodcasts(categoryId, tab, loadMoreKey);
        const paged = extractPaged(res);
        const cards: CatalogCard[] = [];
        for (const item of paged.items) {
          const pod = unwrapPodcast(item);
          if (pod) cards.push(podcastToCard(pod));
        }
        const deduped = deduplicateCards(cards);
        const hasMore = hasLoadMoreKey(paged.loadMoreKey) && deduped.length > 0;
        if (hasMore) setStoredCursor(scope + ":" + (page + 1), paged.loadMoreKey);
        return { cards: deduped, page, has_more: hasMore, card_aspect: "1:1" };
      }

      const scope = "cat_ep:" + categoryId;
      const loadMoreKey = page > 1 ? getStoredCursor(scope + ":" + page) : undefined;
      if (page > 1 && !hasLoadMoreKey(loadMoreKey)) {
        return { cards: [], page, has_more: false, card_aspect: "1:1" };
      }
      const res = await fetchCategoryFeed(categoryId, loadMoreKey);
      const paged = extractPaged(res);
      const cards = extractEpisodeCardsFromAny(paged.items);
      const hasMore = hasLoadMoreKey(paged.loadMoreKey) && cards.length > 0;
      if (hasMore) setStoredCursor(scope + ":" + (page + 1), paged.loadMoreKey);
      return { cards, page, has_more: hasMore, card_aspect: "1:1" };
    }

    if (channel === "history") {
      const tab = str(filters.tab).toLowerCase();
      const isFavorite = tab === "favorite";
      const scope = isFavorite ? "history:favorite" : "history:played";
      const loadMoreKey = page > 1 ? getStoredCursor(scope + ":" + page) : undefined;
      if (page > 1 && !hasLoadMoreKey(loadMoreKey)) {
        return { cards: [], page, has_more: false, card_aspect: "1:1" };
      }
      const res = isFavorite
        ? await fetchFavoriteEpisodes(loadMoreKey, limit)
        : await fetchPlayedEpisodes(loadMoreKey, limit);
      const paged = extractPaged(res);
      const cards = extractEpisodeCardsFromAny(paged.items);
      const hasMore = hasLoadMoreKey(paged.loadMoreKey) && cards.length > 0;
      if (hasMore) setStoredCursor(scope + ":" + (page + 1), paged.loadMoreKey);
      return { cards, page, has_more: hasMore, card_aspect: "1:1" };
    }

    // Default fallback: discovery episode recommendations
    const scope = "default_rec";
    const loadMoreKey = page > 1 ? getStoredCursor(scope + ":" + page) : undefined;
    if (page > 1 && !hasLoadMoreKey(loadMoreKey)) {
      return { cards: [], page, has_more: false, card_aspect: "1:1" };
    }
    const res = await fetchDiscoveryEpisodeRecommend(loadMoreKey);
    const paged = extractPaged(res);
    const cards = extractEpisodeCardsFromAny(paged.items);
    const hasMore = hasLoadMoreKey(paged.loadMoreKey) && cards.length > 0;
    if (hasMore) setStoredCursor(scope + ":" + (page + 1), paged.loadMoreKey);
    return { cards, page, has_more: hasMore, card_aspect: "1:1" };
  } catch (err) {
    throw wrapAuthError(err);
  }
}

// ---------- Search Suggest ----------

export async function suggest(prefix: string): Promise<Suggestion[]> {
  if (!hasCredentials()) return [];
  const kw = str(prefix);
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  const push = (s: Suggestion) => {
    const label = str(s.label);
    if (!label) return;
    const key = (s.variant_id || "") + "::" + label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ ...s, label });
  };

  try {
    if (!kw) {
      const res: any = await searchPreset();
      const collectPreset = (val: any) => {
        if (!val) return;
        if (typeof val === "string") {
          push({ label: val, subtitle: "热门搜索", playable: false });
          return;
        }
        if (Array.isArray(val)) {
          for (const it of val) collectPreset(it);
          return;
        }
        if (typeof val === "object") {
          const single = str(val.text || val.word || val.keyword || val.query || val.title || val.name);
          if (single) {
            push({
              label: single,
              subtitle: str(val.subtitle || val.desc) || "热门搜索",
              variant_id: str(val.pid) ? "pod:" + str(val.pid) : str(val.eid) ? "ep:" + str(val.eid) : undefined,
              playable: Boolean(str(val.pid) || str(val.eid)),
            });
          }
          for (const field of ["keywords", "hotKeywords", "words", "presets", "items", "list", "trending"]) {
            if (Array.isArray(val[field])) collectPreset(val[field]);
          }
          if (typeof val.preset === "string" || Array.isArray(val.preset)) collectPreset(val.preset);
          if (typeof val.searchPlaceholder === "string") collectPreset(val.searchPlaceholder);
        }
      };
      // Read top-level { text, keywords, ... } first, then nested res.data if present.
      collectPreset(res);
      if (res && typeof res === "object" && res.data !== undefined) {
        collectPreset(res.data);
      }
      return out.slice(0, 15);
    }

    const res: any = await searchSuggest(kw);
    const roots: any[] = [];
    if (res !== undefined && res !== null) roots.push(res);
    if (res && typeof res === "object" && !Array.isArray(res) && res.data !== undefined && res.data !== null) {
      roots.push(res.data);
    }

    for (const root of roots) {
      const podcasts = Array.isArray(root?.podcasts)
        ? root.podcasts
        : Array.isArray(root?.podcastList)
          ? root.podcastList
          : [];
      for (const p of podcasts) {
        const pod = unwrapPodcast(p);
        if (!pod) continue;
        putPodcastCache(pod);
        const anyPod = pod as any;
        const sub = [
          str(anyPod.author),
          num(anyPod.episodeCount) > 0 ? num(anyPod.episodeCount) + " 期" : "",
        ]
          .filter(Boolean)
          .join(" · ");
        push({
          label: str(anyPod.title) || str(anyPod.pid),
          subtitle: sub || "播客",
          variant_id: "pod:" + str(anyPod.pid),
          playable: true,
        });
      }

      const episodes = Array.isArray(root?.episodes) ? root.episodes : [];
      for (const e of episodes) {
        const ep = unwrapEpisode(e);
        if (!ep) continue;
        putEpisodeCache(ep);
        const anyEp = ep as any;
        push({
          label: str(anyEp.title) || str(anyEp.eid),
          subtitle: str(anyEp.podcast?.title) || "单集",
          variant_id: "ep:" + str(anyEp.eid),
          playable: true,
        });
      }

      const rawKeywords = Array.isArray(root)
        ? root
        : Array.isArray(root?.keywords)
          ? root.keywords
          : Array.isArray(root?.words)
            ? root.words
            : Array.isArray(root?.suggestions)
              ? root.suggestions
              : Array.isArray(root?.items)
                ? root.items
                : [];
      for (const item of rawKeywords) {
        if (typeof item === "string") {
          push({ label: item, playable: false });
        } else if (item && typeof item === "object") {
          const pod = unwrapPodcast(item);
          if (pod) {
            putPodcastCache(pod);
            push({
              label: str((pod as any).title),
              subtitle: str((pod as any).author) || "播客",
              variant_id: "pod:" + str((pod as any).pid),
              playable: true,
            });
            continue;
          }
          const ep = unwrapEpisode(item);
          if (ep) {
            putEpisodeCache(ep);
            push({
              label: str((ep as any).title),
              subtitle: str((ep as any).podcast?.title) || "单集",
              variant_id: "ep:" + str((ep as any).eid),
              playable: true,
            });
            continue;
          }
          const label = str(item.text || item.word || item.keyword || item.title || item.name);
          if (label) push({ label, playable: false });
        }
      }
    }

    return out.slice(0, 15);
  } catch {
    return [];
  }
}

// ---------- Detail ----------

async function loadEpisodeMeta(eid: string): Promise<{ episode: XyzEpisode; signedUsed: boolean }> {
  if (hasCredentials()) {
    try {
      const raw = await fetchEpisode(eid);
      const ep = unwrapEpisode(raw);
      if (ep) {
        putEpisodeCache(ep);
        return { episode: ep, signedUsed: true };
      }
    } catch (err) {
      if (!isAuthError(err)) {
        // Also fall back to SSR if API failed transiently and guest page exists
        try {
          const web = await fetchWebEpisode(eid);
          const ep = unwrapEpisode(web?.episode || web);
          if (ep) {
            putEpisodeCache(ep);
            return { episode: ep, signedUsed: false };
          }
        } catch {
          // rethrow original API error
        }
        throw err;
      }
    }
  }
  const web = await fetchWebEpisode(eid);
  const ep = unwrapEpisode(web?.episode || web);
  if (!ep) throw new Error("未找到该小宇宙单集：" + eid);
  putEpisodeCache(ep);
  return { episode: ep, signedUsed: false };
}

async function loadPodcastMeta(pid: string): Promise<{ podcast: XyzPodcast; webEpisodes?: XyzEpisode[] }> {
  if (hasCredentials()) {
    try {
      const raw = await fetchPodcast(pid);
      const pod = unwrapPodcast(raw);
      if (pod) {
        putPodcastCache(pod);
        return { podcast: pod };
      }
    } catch (err) {
      if (!isAuthError(err)) {
        try {
          const web = await fetchWebPodcast(pid);
          const pod = unwrapPodcast(web?.podcast || web);
          if (pod) {
            putPodcastCache(pod);
            return { podcast: pod, webEpisodes: Array.isArray(web?.episodes) ? web.episodes : undefined };
          }
        } catch {
          // rethrow original error
        }
        throw err;
      }
    }
  }
  const web = await fetchWebPodcast(pid);
  const pod = unwrapPodcast(web?.podcast || web);
  if (!pod) throw new Error("未找到该小宇宙播客：" + pid);
  putPodcastCache(pod);
  const webEps = Array.isArray(web?.episodes)
    ? web.episodes
    : Array.isArray((pod as any).episodes)
      ? ((pod as any).episodes as XyzEpisode[])
      : undefined;
  if (webEps) {
    for (const ep of webEps) {
      putEpisodeCache({ ...ep, pid: str((ep as any).pid) || pid, podcast: ep.podcast || pod });
    }
  }
  return { podcast: pod, webEpisodes: webEps };
}

async function detailEpisode(eid: string): Promise<WorkDetail> {
  const { episode: ep, signedUsed } = await loadEpisodeMeta(eid);
  const anyEp = ep as any;
  const pid = str(anyEp.pid || anyEp.podcast?.pid);

  let relatedCards: CatalogCard[] = [];
  let aiBrief = "";
  if (signedUsed && hasCredentials()) {
    const [relRes, aiRes] = await Promise.allSettled([
      fetchRelatedEpisodes(eid),
      fetchAISummaryBrief(eid),
    ]);
    if (relRes.status === "fulfilled" && relRes.value) {
      const relList = Array.isArray(relRes.value)
        ? relRes.value
        : extractPaged(relRes.value).items;
      relatedCards = extractEpisodeCardsFromAny(relList);
    }
    if (aiRes.status === "fulfilled" && aiRes.value) {
      const val = aiRes.value as any;
      aiBrief = typeof val === "string" ? str(val) : str(val?.brief || val?.summary?.brief);
    }
  }

  const body = stripShownotesHtml(anyEp.shownotes || anyEp.description || "");
  const description = aiBrief
    ? "【AI 摘要】\n" + aiBrief + (body ? "\n\n" + body : "")
    : body;

  const card = episodeToCard(ep);
  card.author_id = pid ? "pod:" + pid : "";
  const actorName = str(anyEp.podcast?.title || anyEp.podcast?.author);
  if (actorName) card.actors = [actorName];
  if (num(anyEp.duration) > 0) card.duration_sec = num(anyEp.duration);
  if (description) card.description = description;

  const social: NoteSocial = {
    author_id: pid ? "pod:" + pid : undefined,
    author_name: actorName || undefined,
    author_avatar: pickPic(anyEp.podcast?.image) || undefined,
    time_text: formatTimeText(anyEp.pubDate) || undefined,
    likes: num(anyEp.clapCount) || undefined,
    collects: num(anyEp.favoriteCount) || undefined,
    comments: num(anyEp.commentCount) || undefined,
    views: num(anyEp.playCount) || undefined,
    liked: anyEp.isLiked === true || undefined,
    collected: anyEp.isFavorited === true || undefined,
    following: str(anyEp.podcast?.subscriptionStatus).toUpperCase() === "ON" || undefined,
  };

  return {
    card,
    description,
    current_episode_count: 1,
    total_episode_count: 1,
    episode_progress_text: num(anyEp.duration) > 0 ? formatDuration(num(anyEp.duration)) : "单集",
    related: relatedCards.length > 0 ? relatedCards : undefined,
    social,
  };
}

async function detailPodcast(pid: string): Promise<WorkDetail> {
  const { podcast: pod } = await loadPodcastMeta(pid);
  const anyPod = pod as any;
  const brief = stripShownotesHtml(anyPod.brief || "");
  const fullDesc = stripShownotesHtml(anyPod.description || "");
  const descParts: string[] = [];
  if (str(anyPod.author)) descParts.push("主播：" + str(anyPod.author));
  if (brief) descParts.push(brief);
  if (fullDesc && fullDesc !== brief) descParts.push(fullDesc);
  const description = descParts.join("\n\n");

  const card = podcastToCard(pod);
  if (description) card.description = description;

  const subCount = num(anyPod.subscriptionCount);
  const epCount = num(anyPod.episodeCount);
  const social: NoteSocial = {
    author_id: "pod:" + pid,
    author_name: str(anyPod.title || anyPod.author) || undefined,
    author_avatar: pickPic(anyPod.image) || undefined,
    following: str(anyPod.subscriptionStatus).toUpperCase() === "ON" || undefined,
  };

  return {
    card,
    description,
    follower_count: subCount || undefined,
    current_episode_count: epCount || undefined,
    total_episode_count: epCount || undefined,
    episode_progress_text: epCount > 0 ? `共 ${epCount} 期` : undefined,
    social,
  };
}

export async function detail(variantID: string): Promise<WorkDetail> {
  const parsed = parseTargetId(variantID);
  if (!parsed.id) throw new Error("缺少小宇宙作品 ID");

  if (parsed.kind === "ep") return detailEpisode(parsed.id);
  if (parsed.kind === "pod") return detailPodcast(parsed.id);

  // Bare 24-hex ID: try episode first, fallback to podcast on error
  try {
    return await detailEpisode(parsed.id);
  } catch {
    return await detailPodcast(parsed.id);
  }
}

// ---------- Episodes ----------

function mapEpisodeItem(
  ep: XyzEpisode,
  number: number,
  fallbackPid: string,
  progress?: XyzPlaybackProgress,
): EpisodeItem {
  const anyEp = ep as any;
  const eid = str(anyEp.eid);
  const pid = str(anyEp.pid || anyEp.podcast?.pid || fallbackPid);
  const durSec = Math.max(0, num(anyEp.duration));
  const posSec = progressSeconds(progress);
  const watched = Boolean(anyEp.isFinished || (posSec > 0 && isNearEnd(posSec, durSec)));
  const pct =
    durSec > 0 && posSec > 0
      ? Math.min(100, Math.round((posSec / durSec) * 1000) / 10)
      : watched
        ? 100
        : 0;

  return {
    id: eid,
    number,
    title: str(anyEp.title) || eid,
    token: "ep:" + eid + (pid ? ":" + pid : ""),
    playback_count: num(anyEp.playCount) || undefined,
    duration_sec: durSec > 0 ? durSec : undefined,
    position_sec: posSec > 0 ? posSec : undefined,
    progress_percent: pct > 0 ? pct : undefined,
    watched: watched || undefined,
  };
}

async function singleEpisodePage(
  eid: string,
  fallbackPid: string,
  offset: number,
  limit: number,
): Promise<EpisodePage> {
  if (offset > 0) {
    return { episodes: [], offset, limit, total_count: 1, has_more: false };
  }
  let ep = getEpisodeCache(eid);
  if (!ep) {
    ep = (await loadEpisodeMeta(eid)).episode;
  }
  let prog: XyzPlaybackProgress | undefined;
  if (hasCredentials()) {
    try {
      const progRes = await fetchPlaybackProgress([eid]);
      prog = extractProgressMap(progRes).get(eid);
    } catch {
      // ignore progress enrichment errors
    }
  }
  const item = mapEpisodeItem(ep, 1, fallbackPid, prog);
  return {
    episodes: [item],
    offset: 0,
    limit,
    total_count: 1,
    has_more: false,
  };
}

async function podcastEpisodesPage(
  pid: string,
  offset: number,
  limit: number,
): Promise<EpisodePage> {
  const cachedPod = getPodcastCache(pid);
  const knownTotal = num((cachedPod as any)?.episodeCount);

  if (hasCredentials()) {
    const scope = "pod_ep_off:" + pid;
    const loadMoreKey = offset > 0 ? getStoredCursor(scope + ":" + offset) : undefined;
    if (offset > 0 && !hasLoadMoreKey(loadMoreKey)) {
      return {
        episodes: [],
        offset,
        limit,
        total_count: Math.max(knownTotal, offset),
        has_more: false,
      };
    }

    try {
      const res = await fetchPodcastEpisodes(pid, "desc", loadMoreKey, limit);
      const paged = extractPaged(res);
      const eps = paged.items
        .map((it) => unwrapEpisode(it))
        .filter((e): e is XyzEpisode => e !== null)
        .map((ep) => {
          const enriched: XyzEpisode = {
            ...ep,
            pid: str((ep as any).pid) || pid,
            podcast: ep.podcast || cachedPod || undefined,
          };
          putEpisodeCache(enriched);
          return enriched;
        });

      let progMap = new Map<string, XyzPlaybackProgress>();
      const eids = eps.map((e) => str((e as any).eid)).filter(Boolean);
      if (eids.length > 0) {
        try {
          const progRes = await fetchPlaybackProgress(eids);
          progMap = extractProgressMap(progRes);
        } catch {
          // ignore progress fetch failures
        }
      }

      const items = eps.map((ep, idx) =>
        mapEpisodeItem(ep, offset + idx + 1, pid, progMap.get(str((ep as any).eid))),
      );
      const hasMore = hasLoadMoreKey(paged.loadMoreKey) && items.length > 0;
      if (hasMore) {
        setStoredCursor(scope + ":" + (offset + items.length), paged.loadMoreKey);
      }
      const respTotal = num((res as any)?.totalCount ?? (res as any)?.total);
      const effectiveKnown = Math.max(knownTotal, respTotal);
      const totalCount =
        effectiveKnown >= offset + items.length
          ? effectiveKnown
          : hasMore
            ? offset + items.length + limit
            : offset + items.length;
      return {
        episodes: items,
        offset,
        limit,
        total_count: totalCount,
        has_more: hasMore,
      };
    } catch (err) {
      if (!isAuthError(err)) throw err;
      // Fall back to guest SSR if credentials expired
    }
  }

  const web = await fetchWebPodcast(pid);
  if (web?.podcast) putPodcastCache(web.podcast);
  const allEps: XyzEpisode[] = Array.isArray(web?.episodes)
    ? web.episodes
    : Array.isArray((web?.podcast as any)?.episodes)
      ? ((web.podcast as any).episodes as XyzEpisode[])
      : [];
  const slice = allEps.slice(offset, offset + limit);
  const items = slice.map((ep, idx) => {
    const enriched: XyzEpisode = {
      ...ep,
      pid: str((ep as any).pid) || pid,
      podcast: ep.podcast || web?.podcast || cachedPod || undefined,
    };
    putEpisodeCache(enriched);
    return mapEpisodeItem(enriched, offset + idx + 1, pid);
  });
  return {
    episodes: items,
    offset,
    limit,
    total_count: allEps.length,
    has_more: offset + items.length < allEps.length,
  };
}

export async function episodes(
  variantID: string,
  offset: number,
  limit: number,
): Promise<EpisodePage> {
  const off = Math.max(0, Math.trunc(num(offset) || 0));
  const lim = Math.max(1, Math.min(100, Math.trunc(num(limit) || 25)));
  const parsed = parseTargetId(variantID);
  if (!parsed.id) {
    return { episodes: [], offset: off, limit: lim, total_count: 0, has_more: false };
  }

  if (parsed.kind === "ep") {
    return singleEpisodePage(parsed.id, parsed.pid || "", off, lim);
  }
  if (parsed.kind === "pod") {
    return podcastEpisodesPage(parsed.id, off, lim);
  }

  // Bare ID: try episode first, fallback to podcast
  try {
    return await singleEpisodePage(parsed.id, "", off, lim);
  } catch {
    return await podcastEpisodesPage(parsed.id, off, lim);
  }
}

// ---------- Playback Resolution ----------

interface VideoCandidate {
  url: string;
  urlKind: string;
  label?: string;
  quality?: string;
  headers?: Record<string, string>;
}

function detectVideoUrlKind(url: string, explicitKind?: string, mimeType?: string): string {
  const kind = str(explicitKind).toLowerCase();
  if (kind) return kind;
  const lower = url.toLowerCase();
  const mime = str(mimeType).toLowerCase();
  if (lower.includes(".m3u8") || mime.includes("mpegurl") || mime.includes("hls")) return "hls";
  if (lower.includes(".mpd") || mime.includes("dash")) return "dash";
  if (lower.includes(".webm") || mime.includes("webm")) return "webm";
  return "mp4";
}

function extractVideoCandidates(raw: any): VideoCandidate[] {
  const out: VideoCandidate[] = [];
  const seen = new Set<string>();
  const add = (
    urlRaw: unknown,
    labelRaw?: unknown,
    qualityRaw?: unknown,
    kindRaw?: unknown,
    mimeRaw?: unknown,
    headersRaw?: unknown,
  ) => {
    const url = str(urlRaw);
    if (!url || !/^https?:\/\//i.test(url)) return;
    if (seen.has(url)) return;
    seen.add(url);
    const quality = str(qualityRaw);
    const label = str(labelRaw) || quality;
    let headers: Record<string, string> | undefined;
    if (headersRaw && typeof headersRaw === "object" && !Array.isArray(headersRaw)) {
      const h: Record<string, string> = {};
      for (const [k, v] of Object.entries(headersRaw)) {
        const sv = str(v);
        if (k && sv) h[k] = sv;
      }
      if (Object.keys(h).length > 0) headers = h;
    }
    out.push({
      url,
      urlKind: detectVideoUrlKind(url, str(kindRaw), str(mimeRaw)),
      label: label || undefined,
      quality: quality || undefined,
      headers,
    });
  };

  const walk = (node: any, depth: number) => {
    if (!node || depth > 5) return;
    if (typeof node === "string") {
      add(node);
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (typeof node !== "object") return;

    // Inspect richer nested stream lists first so their labels/qualities/headers win over top-level url.
    for (const key of ["streams", "lines", "qualities", "urls", "items", "videos", "sources", "playback", "data", "video", "hls", "mp4"]) {
      if (node[key] !== undefined && node[key] !== null) {
        walk(node[key], depth + 1);
      }
    }

    const label = node.label || node.name || node.title;
    const quality = node.quality || node.definition || node.resolution || (node.height ? node.height + "p" : "");
    const kind = node.urlKind || node.url_kind;
    const mime = node.mimeType || node.mime_type || node.format;
    const headers = node.headers;

    if (typeof node.url === "string") add(node.url, label, quality, kind, mime, headers);
    if (typeof node.hlsUrl === "string") add(node.hlsUrl, label || "HLS", quality || "HLS", "hls", mime, headers);
    if (typeof node.m3u8Url === "string") add(node.m3u8Url, label || "HLS", quality || "HLS", "hls", mime, headers);
    if (typeof node.mp4Url === "string") add(node.mp4Url, label || "MP4", quality || "MP4", "mp4", mime, headers);
    if (typeof node.playUrl === "string") add(node.playUrl, label, quality, kind, mime, headers);
    if (typeof node.streamUrl === "string") add(node.streamUrl, label, quality, kind, mime, headers);
    if (typeof node.src === "string") add(node.src, label, quality, kind, mime, headers);
  };

  walk(raw, 0);
  return out;
}

async function resolvePlaybackInternal(
  token: string,
  includeProgress: boolean,
): Promise<{
  eid: string;
  pid: string;
  canonicalToken: string;
  ep: XyzEpisode;
  lines: LineOption[];
  lineHeaders: Map<string, Record<string, string>>;
  resumePositionSec: number;
  durationSec: number;
}> {
  const parsed = parseTargetId(token);
  if (!parsed.id) throw new Error("缺少单集播放标识");

  let eid = parsed.id;
  let fallbackPid = parsed.pid || "";

  // If caller passed a podcast ID directly, resolve its latest episode cleanly
  if (parsed.kind === "pod") {
    const page = await podcastEpisodesPage(parsed.id, 0, 1);
    if (!page.episodes.length) throw new Error("该播客暂无可播放的单集");
    eid = page.episodes[0].id;
    fallbackPid = parsed.id;
  }

  let ep = getEpisodeCache(eid);
  const anyCached = ep as any;
  const hasPlayableHint = Boolean(
    anyCached &&
      (str(anyCached.media?.source?.url || anyCached.enclosure?.url) ||
        anyCached.isPrivateMedia ||
        anyCached.video),
  );
  if (!ep || !hasPlayableHint) {
    ep = (await loadEpisodeMeta(eid)).episode;
  }

  const anyEp = ep as any;
  const pid = str(anyEp.pid || anyEp.podcast?.pid || fallbackPid);
  const canonicalToken = "ep:" + eid + (pid ? ":" + pid : "");
  const lines: LineOption[] = [];

  // 1. Primary audio line
  let audioUrl = str(anyEp.media?.source?.url || anyEp.enclosure?.url);
  let mimeType = str(anyEp.media?.mimeType);
  if ((anyEp.isPrivateMedia || !audioUrl) && hasCredentials()) {
    try {
      const priv: any = await fetchPrivateMedia(eid, str(anyEp.mediaKey) || undefined);
      const privUrl = str(
        priv?.url ||
          priv?.media?.source?.url ||
          priv?.source?.url ||
          priv?.data?.media?.source?.url ||
          priv?.data?.url,
      );
      const privMime = str(
        priv?.mimeType || priv?.media?.mimeType || priv?.data?.media?.mimeType,
      );
      if (privUrl) {
        audioUrl = privUrl;
        if (privMime) mimeType = privMime;
      }
    } catch (err) {
      if (!audioUrl) throw wrapAuthError(err);
    }
  }

  if (audioUrl) {
    const urlKind = detectAudioUrlKind(audioUrl, mimeType || undefined) || "audio";
    lines.push({
      id: "audio",
      provider_id: "audio",
      label: "原声音频",
      url: audioUrl,
      url_kind: urlKind,
      resolve_required: false,
      preference_weight: 100,
      quality: urlKind.toUpperCase(),
    });
  }

  const lineHeaders = new Map<string, Record<string, string>>();

  // 2. Optional video podcast line(s)
  if (anyEp.video && hasCredentials()) {
    try {
      const videoRes = await fetchEpisodeVideoPlayback(eid);
      const candidates = extractVideoCandidates(videoRes);
      for (let i = 0; i < candidates.length; i++) {
        const cand = candidates[i];
        const isFirst = i === 0;
        const pidLine = isFirst ? "video" : "video_" + (i + 1);
        const label = cand.label ? "视频播客 · " + cand.label : isFirst ? "视频播客" : "视频播客 " + (i + 1);
        lines.push({
          id: pidLine,
          provider_id: pidLine,
          label,
          url: cand.url,
          url_kind: cand.urlKind,
          resolve_required: false,
          preference_weight: isFirst ? 80 : Math.max(20, 75 - i * 5),
          quality: cand.quality || cand.urlKind.toUpperCase(),
        });
        if (cand.headers) lineHeaders.set(pidLine, cand.headers);
      }
    } catch {
      // Never fail audio playback if optional video podcast lookup fails.
    }
  }

  if (lines.length === 0) {
    if (anyEp.isPrivateMedia && !hasCredentials()) {
      throw new Error("该付费或私密单集需要登录小宇宙账号后收听");
    }
    throw new Error("该单集暂无可用音频流地址");
  }

  let resumePositionSec = 0;
  if (includeProgress && hasCredentials()) {
    try {
      const progRes = await fetchPlaybackProgress([eid]);
      const prog = extractProgressMap(progRes).get(eid);
      resumePositionSec = progressSeconds(prog);
    } catch {
      // Best-effort resume lookup
    }
  }

  const durationSec = Math.max(0, num(anyEp.duration));
  return {
    eid,
    pid,
    canonicalToken,
    ep,
    lines,
    lineHeaders,
    resumePositionSec,
    durationSec,
  };
}

export async function resolveEpisode(token: string): Promise<EpisodeResolve> {
  const res = await resolvePlaybackInternal(token, false);
  return {
    episode_id: res.eid,
    episode_token: res.canonicalToken,
    display_name: str((res.ep as any).title) || res.eid,
    episode_number: 1,
    lines: res.lines,
  };
}

export async function resolvePlayable(
  token: string,
  preferredProviderID: string,
): Promise<ResolvedStream> {
  const res = await resolvePlaybackInternal(token, true);
  const pref = str(preferredProviderID).toLowerCase();
  let chosen = res.lines[0];
  if (pref === "video") {
    const vid = res.lines.find(
      (l) => l.provider_id === "video" || l.provider_id.startsWith("video"),
    );
    if (vid) chosen = vid;
  } else if (pref) {
    const matched = res.lines.find(
      (l) => l.provider_id.toLowerCase() === pref || l.id.toLowerCase() === pref,
    );
    if (matched) chosen = matched;
  }

  return {
    stream_url: chosen.url,
    url_kind: chosen.url_kind,
    provider_id: chosen.provider_id,
    label: chosen.label,
    headers: res.lineHeaders.get(chosen.provider_id),
    episode_id: res.eid,
    episode_token: res.canonicalToken,
    display_name: str((res.ep as any).title) || res.eid,
    resume_position_sec: res.resumePositionSec > 0 ? res.resumePositionSec : undefined,
    duration_sec: res.durationSec > 0 ? res.durationSec : undefined,
    lines: res.lines,
  };
}

// ---------- Comments & Post Comment ----------

function mapComment(raw: XyzComment): CommentItem | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as any;
  const id = str(c.id);
  if (!id) return null;
  const authorObj = c.author || {};
  const images: string[] = [];
  if (Array.isArray(c.pictures)) {
    for (const pic of c.pictures) {
      const u = pickPic(pic);
      if (u) images.push(u);
    }
  }
  const replyCount = num(c.threadReplyCount ?? c.replyCount);
  const item: CommentItem = {
    id,
    author: str(authorObj.nickname || authorObj.name) || "小宇宙听友",
    avatar: pickUserAvatar(authorObj) || undefined,
    text: str(c.text),
    time_text: formatTimeText(c.createdAt) || undefined,
    location: str(c.ipLoc) || undefined,
    like_count: num(c.likeCount) || undefined,
    liked: c.liked === true || undefined,
    reply_count: replyCount || undefined,
    pinned: c.pinned === true || undefined,
    is_author: str(c.authorAssociation).toUpperCase() === "PODCASTER" || undefined,
    images: images.length > 0 ? images : undefined,
    author_id: str(authorObj.uid) || undefined,
  };

  if (Array.isArray(c.replies) && c.replies.length > 0) {
    const replies: CommentReplyItem[] = [];
    for (const r of c.replies) {
      const mapped = mapReply(r);
      if (mapped) replies.push(mapped);
    }
    if (replies.length > 0) {
      item.replies = replies;
      item.reply_has_more = replyCount > replies.length;
    }
  }

  return item;
}

function mapReply(raw: XyzComment): CommentReplyItem | null {
  const base = mapComment(raw);
  if (!base) return null;
  const c = raw as any;
  const replyTo = str(
    c.replyToComment?.author?.nickname ||
      c.replyToUser?.nickname ||
      c.replyTo?.nickname,
  );
  return replyTo ? { ...base, reply_to: replyTo } : base;
}

export async function comments(
  workID: string,
  cursor: string,
  rootCommentID: string,
  replyCursor: string,
): Promise<CommentsPage> {
  const rootId = str(rootCommentID);
  if (rootId) {
    requireSignedIn();
    try {
      const res = await fetchCommentThread(rootId, parseCursorValue(replyCursor));
      const paged = extractPaged<XyzComment>(res);
      const replies = paged.items
        .map(mapReply)
        .filter((r): r is CommentReplyItem => r !== null);
      const nextReplyCursor = encodeCursorValue(paged.loadMoreKey);
      return {
        comments: [],
        root_id: rootId,
        replies,
        reply_cursor: nextReplyCursor || undefined,
        reply_has_more: Boolean(nextReplyCursor) && replies.length > 0,
      };
    } catch (err) {
      throw wrapAuthError(err);
    }
  }

  const parsed = parseTargetId(workID);
  if (!parsed.id || parsed.kind === "pod") {
    return { comments: [], has_more: false };
  }
  const eid = parsed.id;

  if (hasCredentials()) {
    try {
      const res = await fetchPrimaryComments(eid, "HOT", parseCursorValue(cursor));
      const paged = extractPaged<XyzComment>(res);
      const mapped = paged.items
        .map(mapComment)
        .filter((c): c is CommentItem => c !== null);
      const nextCursor = encodeCursorValue(paged.loadMoreKey);
      return {
        comments: mapped,
        cursor: nextCursor || undefined,
        has_more: Boolean(nextCursor) && mapped.length > 0,
      };
    } catch (err) {
      if (!isAuthError(err) || str(cursor)) {
        throw wrapAuthError(err);
      }
      // Fall back to guest SSR comments if token expired on page 1
    }
  }

  if (str(cursor)) return { comments: [], has_more: false };
  const web = await fetchWebEpisode(eid);
  const webComments: XyzComment[] = Array.isArray(web?.comments) ? web.comments : [];
  const mapped = webComments
    .map(mapComment)
    .filter((c): c is CommentItem => c !== null);
  return {
    comments: mapped,
    has_more: false,
  };
}

export async function postComment(
  workID: string,
  text: string,
  targetCommentID: string,
): Promise<CommentItem> {
  requireSignedIn();
  const content = str(text);
  if (!content) throw new Error("评论内容不能为空");
  const parsed = parseTargetId(workID);
  if (!parsed.id || parsed.kind === "pod") {
    throw new Error("请在单集页面发表评论");
  }
  try {
    const res: any = await postEpisodeComment(
      parsed.id,
      content,
      str(targetCommentID) || undefined,
    );
    const rawComment = res?.comment || res?.data || res;
    const mapped = mapComment(rawComment);
    if (mapped) return mapped;
    return {
      id: str(rawComment?.id) || String(hostNow()),
      author: "我",
      text: content,
      time_text: "刚刚",
    };
  } catch (err) {
    throw wrapAuthError(err);
  }
}

// ---------- Interactions (like / collect / follow) ----------

export async function interact(workID: string, action: string, on: boolean): Promise<void> {
  requireSignedIn();
  const act = str(action).toLowerCase();
  const enabled = Boolean(on);
  const parsed = parseTargetId(workID);
  if (!parsed.id) throw new Error("缺少小宇宙互动目标 ID");

  try {
    if (act === "like") {
      if (parsed.kind === "pod") throw new Error("暂不支持对播客主页点赞");
      try {
        await updateEpisodeLike(parsed.id, enabled);
      } catch (err) {
        if (enabled && !isAuthError(err)) {
          await createClap(parsed.id);
        } else {
          throw err;
        }
      }
      const cached = getEpisodeCache(parsed.id);
      if (cached) {
        putEpisodeCache({ ...cached, isLiked: enabled } as XyzEpisode);
      }
      return;
    }

    if (act === "collect") {
      if (parsed.kind === "pod") throw new Error("请使用订阅功能收藏播客");
      await updateFavorite(parsed.id, enabled);
      const cached = getEpisodeCache(parsed.id);
      if (cached) {
        putEpisodeCache({ ...cached, isFavorited: enabled });
      }
      return;
    }

    if (act === "follow") {
      let pid = "";
      if (parsed.kind === "pod") {
        pid = parsed.id;
      } else {
        pid = parsed.pid || "";
        if (!pid) {
          const cachedEp = getEpisodeCache(parsed.id);
          pid = str((cachedEp as any)?.pid || (cachedEp as any)?.podcast?.pid);
        }
        if (!pid) {
          try {
            const raw = await fetchEpisode(parsed.id);
            const ep = unwrapEpisode(raw);
            if (ep) {
              putEpisodeCache(ep);
              pid = str((ep as any).pid || (ep as any).podcast?.pid);
            }
          } catch {
            // Fall through to bare ID check below
          }
        }
        if (!pid && parsed.kind === "bare") {
          pid = parsed.id;
        }
      }
      if (!pid) throw new Error("未找到要订阅的播客信息");
      await updateSubscription(pid, enabled);
      const cachedPod = getPodcastCache(pid);
      if (cachedPod) {
        putPodcastCache({
          ...cachedPod,
          subscriptionStatus: enabled ? "ON" : "OFF",
        });
      }
      return;
    }

    throw new Error("小宇宙暂不支持的互动操作：" + action);
  } catch (err) {
    throw wrapAuthError(err);
  }
}

// ---------- Playback Progress Sync ----------

export async function reportPlayProgress(ev: PlayProgressEvent): Promise<void> {
  if (!hasCredentials() || !ev) return;

  let eid = "";
  let pid = "";

  const tok = str(ev.episode_token);
  if (tok) {
    const p = parseTargetId(tok);
    if (p.kind !== "pod" && p.id) {
      eid = p.id;
      if (p.pid) pid = p.pid;
    }
  }
  if (!eid && str(ev.episode_id)) {
    const p = parseTargetId(str(ev.episode_id));
    if (p.kind !== "pod" && p.id) {
      eid = p.id;
      if (!pid && p.pid) pid = p.pid;
    }
  }
  if (!eid && str(ev.work_id)) {
    const p = parseTargetId(str(ev.work_id));
    if (p.kind !== "pod" && p.id) {
      eid = p.id;
      if (!pid && p.pid) pid = p.pid;
    }
  }
  if (!eid) return;

  if (!pid) {
    const cached = getEpisodeCache(eid);
    pid = str((cached as any)?.pid || (cached as any)?.podcast?.pid);
  }

  const eventType = str(ev.event || "progress").toLowerCase();
  const posSec = Math.max(0, num(ev.position_sec));
  const durSec = Math.max(0, num(ev.duration_sec));

  if (eventType === "start") {
    await markEpisodePlayed(eid);
    return;
  }

  if (eventType === "progress" || eventType === "pause" || eventType === "stop") {
    if (!pid && posSec > 0) {
      try {
        const raw = await fetchEpisode(eid);
        const ep = unwrapEpisode(raw);
        if (ep) {
          putEpisodeCache(ep);
          pid = str((ep as any).pid || (ep as any).podcast?.pid);
        }
      } catch {
        // ignore lookup failure
      }
    }
    if (pid && posSec > 0) {
      await updatePlaybackProgress(eid, pid, posSec);
    }
    if (durSec > 0 && isNearEnd(posSec, durSec)) {
      await markEpisodeFinished(eid);
    }
  }
}

// ---------- User / Podcast Profile ----------

export async function userProfile(userID: string): Promise<UserProfile> {
  const parsed = parseTargetId(userID);
  const pid = parsed.id;
  if (!pid) throw new Error("缺少播客 ID");

  const { podcast: pod } = await loadPodcastMeta(pid);
  const anyPod = pod as any;
  const author = str(anyPod.author);
  const body = stripShownotesHtml(anyPod.brief || anyPod.description || "");
  return {
    id: "pod:" + pid,
    name: str(anyPod.title) || pid,
    avatar: pickPic(anyPod.image) || undefined,
    avatar_square: true,
    desc: [author ? "主播：" + author : "", body].filter(Boolean).join("\n"),
    fans: num(anyPod.subscriptionCount) || 0,
    posts: num(anyPod.episodeCount) || 0,
    following: str(anyPod.subscriptionStatus).toUpperCase() === "ON",
  };
}

// ---------- Auth & QR Login Hooks ----------

export async function authStatus(): Promise<AuthInfo> {
  const st: XyzAuthState = await apiAuthStatus();
  const anySt = st as any;
  const signedIn = Boolean(anySt?.signedIn ?? anySt?.signed_in);
  return {
    signed_in: signedIn,
    user_id: signedIn ? str(anySt?.userId ?? anySt?.user_id ?? anySt?.uid) || undefined : undefined,
    nickname: signedIn ? str(anySt?.nickname) || undefined : undefined,
    avatar: signedIn ? str(anySt?.avatar) || undefined : undefined,
  };
}

export async function importCookie(raw: string): Promise<void> {
  await apiImportCookie(raw);
  clearCaches();
}

export async function logout(): Promise<void> {
  clearCaches();
  await apiLogout();
}

export async function qrStart(): Promise<QRSessionStart> {
  const res: XyzQRCreateResult = await apiQrStart();
  const anyRes = res as any;
  const sessionId = str(anyRes?.id || anyRes?.sessionId || anyRes?.session_id);
  const qrUrl = str(anyRes?.url || anyRes?.qrUrl || anyRes?.qr_url);
  if (!sessionId || !qrUrl) {
    throw new Error("获取小宇宙登录二维码失败");
  }
  return {
    session_id: sessionId,
    qr_url: qrUrl,
    expires_in_sec: 180,
    poll_interval_sec: 2,
    hint: "打开小宇宙 App 扫一扫确认登录",
  };
}

export async function qrPoll(sessionId: string): Promise<QRSessionPoll> {
  const res: XyzQRPollResult = await apiQrPoll(sessionId);
  const anyRes = res as any;
  const status = str(anyRes?.status) || "waiting";
  if (status === "confirmed") {
    clearCaches();
  }
  return {
    status,
    message: str(anyRes?.message) || undefined,
    account: str(anyRes?.account) || undefined,
  };
}

