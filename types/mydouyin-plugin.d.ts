export {};

declare global {
	const host: {
		config(): { baseUrl: string; proxyUrl: string; direct: boolean; hevcAudioProbe?: boolean; cctvH5E?: boolean };
		hmacSHA256Hex(secret: string, message: string): string;
		sha256Hex(message: string): string;
		md5Hex(message: string): string;
		randomHex(numBytes?: number): string;
		nowMillis(): number;
		/** Waits up to 5 s; MyDouyin after 0.3.23 only, so check it is there. */
		sleepMillis?(ms: number): void;
		kvGet(key: string): string | undefined;
		kvSet(key: string, value: string | null | undefined): void;
		cacheGet?(key: string, reserve?: boolean): string;
		cacheSet?(key: string, value: string): void;
		getCookieHeader(rawUrl: string): string;
		importCookie(rawCookie: string, targetUrl?: string): void;
		clearCookies(): void;
	};
}

export interface FilterOption {
	value: string;
	label: string;
}

export interface FilterGroup {
	key: string;
	label: string;
	options: FilterOption[];
}

export interface ChannelSpec {
	id: string;
	title: string;
	kind: "shelves" | "grid" | "short_feed";
	filters?: FilterGroup[];
}

export interface CatalogCard {
	id: string;
	work_id?: string;
	title: string;
	content_kind?: string;
	year?: number;
	area?: string;
	language?: string;
	genres?: string[];
	actors?: string[];
	directors?: string[];
	poster_url?: string;
	backdrop_url?: string;
	remarks?: string;
	description?: string;
	heat_value?: number;
	score?: string;
	playable?: boolean;
	poster_aspect?: number;
	avatar_url?: string;
	author_id?: string;
	author_token?: string;
	read_at?: number;
}

export interface FeedSection {
	id: string;
	type?: string;
	title: string;
	subtitle?: string;
	more?: string;
	cards: CatalogCard[];
}

export interface HomeFeed {
	sections: FeedSection[];
	next_cursor?: string;
	has_more?: boolean;
}

export interface BrowseQuery {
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

export interface BrowsePage {
	cards: CatalogCard[];
	page: number;
	has_more: boolean;
}

export interface Suggestion {
	label: string;
	subtitle?: string;
	variant_id?: string;
	playable?: boolean;
}

export interface PlaybackEntry {
	episode_id: string;
	token: string;
	display_name?: string;
	episode_number?: number;
	provider_id?: string;
	play_from?: string;
	resolve_required?: boolean;
}

export interface ShortDramaItem {
	card: CatalogCard;
	playback_entry: PlaybackEntry;
}

export interface ShortDramaFeed {
	items: ShortDramaItem[];
	next_cursor?: string;
	has_more?: boolean;
}

export interface CalendarDay {
	day: string;
	label: string;
	cards: CatalogCard[];
}

export interface SeasonVariant {
	id: string;
	title: string;
	season?: string;
	remarks?: string;
}

export interface GalleryImage {
	url: string;
	width?: number;
	height?: number;
}

export interface NoteSocial {
	author_id?: string;
	author_name?: string;
	author_avatar?: string;
	author_token?: string;
	time_text?: string;
	location?: string;
	tags?: string[];
	likes?: number;
	collects?: number;
	comments?: number;
	shares?: number;
	liked?: boolean;
	collected?: boolean;
	following?: boolean;
}

export interface WorkDetail {
	card: CatalogCard;
	images?: GalleryImage[];
	description?: string;
	current_episode_count?: number;
	total_episode_count?: number;
	episode_progress_text?: string;
	variants?: SeasonVariant[];
	social?: NoteSocial;
}

export interface EpisodeItem {
	id: string;
	number: number;
	track?: string;
	key?: string;
	title: string;
	token: string;
	playback_count?: number;
}

export interface EpisodePage {
	episodes: EpisodeItem[];
	offset: number;
	limit: number;
	total_count: number;
	has_more: boolean;
}

export interface LineOption {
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

export interface EpisodeResolve {
	episode_id: string;
	episode_token: string;
	display_name?: string;
	episode_number?: number;
	prev_episode_token?: string;
	next_episode_token?: string;
	lines: LineOption[];
}

export interface ResolvedStream {
	stream_url: string;
	/** Stream media kind, e.g. "m3u8", "mp4", "live", "live_audio", "live_hls", "audio", "mp3", "aac". */
	url_kind: string;
	is_live?: boolean;
	provider_id?: string;
	label?: string;
	headers?: Record<string, string>;
	sniff_container_magic?: boolean;
	episode_id?: string;
	episode_token?: string;
	display_name?: string;
	next_episode_token?: string;
	lines?: LineOption[];
}

export interface DanmakuItem {
	time_ms: number;
	text: string;
	color: number;
	mode: number;
}

export interface AISearchResult {
	answer: string;
	cards: CatalogCard[];
}

export interface AuthInfo {
	signed_in: boolean;
	is_guest?: boolean;
	user_id?: string;
	nickname?: string;
	avatar?: string;
	quota_used?: number;
	quota_max?: number;
}

export interface QRStartResult {
	session_id: string;
	qr_url: string;
	expires_in_sec?: number;
	poll_interval_sec?: number;
	hint?: string;
}

export interface QRPollResult {
	status: "waiting" | "scanned" | "confirmed" | "expired" | "failed" | string;
	message?: string;
	account?: string;
}

export interface ChapterImage {
	index: number;
	url: string;
	ratio?: number;
	inline?: boolean;
}

export interface ReaderChapter {
	book_id: string;
	item_id: string;
	title: string;
	paragraphs: string[];
	images?: ChapterImage[];
	prev_id?: string;
	next_id?: string;
	index?: number;
	total?: number;
	paragraph?: number;
	progress_at?: number;
	notice?: string;
}

export interface CommentReplyItem extends CommentItem {
	reply_to?: string;
}

export interface CommentItem {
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
	author_token?: string;
	replies?: CommentReplyItem[];
	reply_cursor?: string;
	reply_has_more?: boolean;
}

export interface CommentPage {
	comments: CommentItem[];
	cursor?: string;
	has_more?: boolean;
	root_id?: string;
	replies?: CommentReplyItem[];
	reply_cursor?: string;
	reply_has_more?: boolean;
}

export interface UserProfile {
	id: string;
	name: string;
	avatar?: string;
	red_id?: string;
	location?: string;
	desc?: string;
	follows?: number;
	fans?: number;
	liked?: number;
	following?: boolean;
}

export interface PluginHooks {
	channels?(): Promise<ChannelSpec[]> | ChannelSpec[];
	homeFeed?(cursor: string): Promise<HomeFeed>;
	browseCatalog?(q: BrowseQuery): Promise<BrowsePage>;
	suggest?(prefix: string): Promise<Suggestion[]>;
	shortDramaFeed?(sort: string, cursor: string, limit: number): Promise<ShortDramaFeed>;
	watchCalendar?(kind: string): Promise<CalendarDay[]>;
	detail?(variantId: string): Promise<WorkDetail>;
	episodes?(variantId: string, offset: number, limit: number): Promise<EpisodePage>;
	allEpisodes?(variantId: string): Promise<EpisodeItem[]>;
	readChapter?(bookId: string, itemId: string): Promise<ReaderChapter>;
	saveChapterProgress?(bookId: string, itemId: string, paragraph: number, offset: number): Promise<void>;
	resolveEpisode?(episodeToken: string): Promise<EpisodeResolve>;
	resolveLine?(ticket: string): Promise<LineOption>;
	resolvePlayable?(episodeToken: string, preferredProviderId: string): Promise<ResolvedStream>;
	danmaku?(episodeId: string, emitBatch?: (batch: DanmakuItem[]) => boolean | void): Promise<DanmakuItem[]>;
	emojis?(): Promise<Record<string, string>> | Record<string, string>;
	comments?(workId: string, cursor: string, rootCommentId: string, replyCursor: string): Promise<CommentPage>;
	postComment?(workId: string, text: string, targetCommentId: string): Promise<CommentItem>;
	interact?(workId: string, action: string, on: boolean): Promise<void>;
	userProfile?(userId: string): Promise<UserProfile>;
	aiSearch?(prompt: string, emitDelta?: (chunk: string) => void): Promise<AISearchResult>;
	authStatus?(): Promise<AuthInfo>;
	importCookie?(raw: string): Promise<void> | void;
	logout?(): Promise<void> | void;
	qrStart?(): Promise<QRStartResult>;
	qrPoll?(sessionId: string): Promise<QRPollResult>;
}
