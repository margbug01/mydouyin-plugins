# mydouyin-plugins

Official TypeScript plugin repository for [MyDouyin](https://github.com/margbug01/MyDouyin), executed on the embedded pure-Go `moejs` runtime across macOS, Windows, Linux, NAS Companion, and Android TV.

## Install in MyDouyin

Open **设置** and select **插件市场** in MyDouyin:

1. Click **一键安装** on any listed plugin card to pull and mount it without restarting the app.
2. To subscribe directly to this repository index, paste the index URL into **直链拉取与市场源** and click **拉取安装**:

```text
https://raw.githubusercontent.com/margbug01/mydouyin-plugins/main/index.json
```

You can also install a single plugin directory straight from GitHub or the terminal:

```bash
mydouyin plugin install https://github.com/margbug01/mydouyin-plugins/tree/main/plugins/dongpian
```

## Available plugins

- `acfun` (**MyAcFun**): AcFun videos, categories, rankings, and live rooms with multi-quality HLS/FLV playback, danmaku, comments, search, and direct video/live links.
- `cctv` (**MyTVLive / 电视直播**): Official CCTV channels, national satellite TV via Yangshipin, and Guangdong TV and radio with EPG and multi-quality lines.
- `dongpian` (**MyDongpian / 懂片帝**): Movies, series, anime, variety, vertical short dramas, release schedule, AI plot finder, and multi-line danmaku.
- `emby` (**MyEmby**): Emby client with password and API key sign-in, Continue Watching, Next Up, library channels, DirectPlay with HLS fallback, subtitles, audio tracks, danmaku, TMDB metadata, and progress sync.
- `ins` (**MyIns / Instagram**): Instagram photos, carousels, and Reels with masonry waterfall feeds, discovery channels, creator profiles, search, full-resolution gallery viewer, multi-bitrate video playback, comments, interactions, and Web/Cookie sign-in.
- `jellyfin` (**MyJellyfin**): Jellyfin 10.8 to 10.11+ client with password, API key, and Quick Connect sign-in, and the same playback features as `emby`.
- `radio` (**MyRadio / 网络电台**): Global live internet radio directory powered by [Radio Browser](https://www.radio-browser.info/), with Chinese, music, news, and country channels plus live audio streaming.
- `reddit` (**MyReddit**): Reddit Home, Popular, and community feeds with image galleries, v.redd.it videos, crossposts, nested comments, voting, saving, and Web/Cookie sign-in.
- `twitter` (**MyTwitter / 推特**): X (Twitter) posts and video timeline with guest trending and topics, built-in WebView and Cookie sign-in, For You, Following, Bookmarks, Profile, verified badges, Grok auto-translation, retweets, articles, and replies.
- `webdav` (**MyWebDAV / 网盘影视**): Films and series straight from Alist, OpenList, or any WebDAV server, with folder browsing, a poster wall, DirectPlay, sidecar subtitles, Continue Watching, and optional TMDB metadata and danmaku.
- `weread` (**MyWXRead / 微信读书**): WeChat Read with QR sign-in, synced shelf and reading progress, rankings, search, EPUB/TXT chapters, and book reviews.
- `xhs` (**MyXHS / 小红书**): Xiaohongshu image and video notes with recommended and category feeds, search, gallery reader, multi-bitrate playback, comments, and QR or Cookie sign-in.
- `xiaoyuzhou` (**MyXiaoyuzhou / 小宇宙**): Xiaoyuzhou podcast client with official timed transcripts (auto-follow highlight, click-to-seek, search, copy, and a dedicated shownotes tab), separate right-rail tabs for Comments / Recommendations / Episodes, discovery feeds, editor picks, Top Charts, 19 categories, subscription inbox and 5-tab library (playlist queue, played history, favorites, finished, purchased), podcast & episode search, shownotes & AI summaries, sortable comments, episode claps, listener & podcast profiles, declarative settings, cloud playback sync, QR/Web/Cookie sign-in, and guest share-link playback.
- `zhihu` (**MyZhihu / 知乎**): Zhihu Q&A, Hot List, Zhuanlan articles, Pin photo galleries, and ZVideos, including guest hot list, multi-answer reader with HD images, MP4 playback, comments, stickers, interactions, and QR or Cookie sign-in.

## Repository layout

- `plugins/<id>/manifest.json`: Plugin identity, capabilities, channels, network policy, and filters.
- `plugins/<id>/market.json`: Plugin Market card description, bilingual labels, and tags.
- `plugins/<id>/plugin.ts`: TypeScript entry module compiled directly by `moejs`.
- `plugins/<id>/icon.svg` and `icon.png`: Vector and `128x128` raster icons.
- `sdk/`: The plugin SDK, copied from MyDouyin: type definitions, `manifest.json` schema, platform compatibility matrix, and authoring guide.
- `types/`: Generated entry points to the SDK types, including the built-in `mydouyin:kit/*` modules.
- `patches/<id>.patch`: Changes the sync applies on top of a MyDouyin plugin. Delete one once MyDouyin has the fix.
- `dist/<id>-<version>.mdp`: Deterministic packaged plugin archives with SHA-256 verification.
- `index.json`: Generated Plugin Market index.

## Sync from MyDouyin

The SDK and every plugin except `xiaoyuzhou` are developed in the MyDouyin repository. Copy them here from a checkout of it:

```bash
python3 scripts/sync-from-mydouyin.py --mydouyin ../MyDouyin --all
python3 scripts/sync-from-mydouyin.py --mydouyin ../MyDouyin --plugins emby,webdav
```

Without `--all` or `--plugins`, only the SDK is synced. The script never writes to the MyDouyin checkout. It keeps each existing `market.json`, creates a missing one from `SeedMarketItems()`, skips the Go-backed `comic`, and rebuilds `dist/` and `index.json`. It warns when a plugin's files changed but its version did not: bump the version in MyDouyin before publishing.

Then check every plugin with a `mydouyin` binary built from the same checkout:

```bash
npm run typecheck
python3 scripts/build-market.py --check --verify-bin /path/to/mydouyin
```

`npm run sync -- <arguments>` and `npm run verify -- /path/to/mydouyin` do the same.

## Add or update a plugin

Edit plugins that come from MyDouyin there and sync them; the next sync overwrites changes made here. For the others:

1. Create or edit `plugins/<id>/manifest.json`, `plugins/<id>/market.json`, and `plugins/<id>/plugin.ts`.
2. Bump `version` in `plugins/<id>/manifest.json` whenever you change packaged files.
3. Run the TypeScript check and MyDouyin runtime probe:

```bash
npx --yes --package typescript@5.7.3 tsc -p tsconfig.json --noEmit
mydouyin plugin verify --probe ./plugins/<id>
```

4. Rebuild `dist/*.mdp` and `index.json`. This also checks each `manifest.json` against `sdk/manifest.schema.json`:

```bash
python3 scripts/build-market.py
python3 scripts/build-market.py --check
```

5. To sync the built archives and `index.json` to Cloudflare R2 (`https://dl.imclawd.tech/mydouyin/plugins/index.json`), run:

```bash
./scripts/publish-r2.sh
```

## License

Apache License 2.0. See `LICENSE`.
