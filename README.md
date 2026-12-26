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

- `dongpian` (**MyDongpian / 懂片帝**): Movies, series, anime, variety, vertical short dramas, release schedule, AI plot finder, and multi-line danmaku.
- `ins` (**MyIns / Instagram**): Instagram photos, carousels, and Reels with masonry waterfall feeds, discovery channels, creator profiles, search, full-resolution gallery viewer, multi-bitrate video playback, comments, interactions, and Web/Cookie sign-in.
- `radio` (**MyRadio / 网络电台**): Global live internet radio directory powered by [Radio Browser](https://www.radio-browser.info/), with Chinese, music, news, and country channels plus live audio streaming.
- `reddit` (**MyReddit**): Reddit Home, Popular, and community feeds with image galleries, v.redd.it videos, crossposts, nested comments, voting, saving, and Web/Cookie sign-in.
- `twitter` (**MyTwitter / 推特**): X (Twitter) posts and video timeline with guest trending and topics, built-in WebView and Cookie sign-in, For You, Following, Bookmarks, Profile, verified badges, Grok auto-translation, retweets, articles, and replies.
- `xiaoyuzhou` (**MyXiaoyuzhou / 小宇宙**): Xiaoyuzhou podcast client with discovery feeds, editor picks, Top Charts, 19 categories, subscription inbox and library, podcast & episode search, shownotes & AI summaries, comments, interactions, cloud playback sync, QR/Web/Cookie sign-in, and guest share-link playback.
- `zhihu` (**MyZhihu / 知乎**): Zhihu Q&A, Hot List, Zhuanlan articles, Pin photo galleries, and ZVideos, including guest hot list, multi-answer reader with HD images, MP4 playback, comments, stickers, interactions, and QR or Cookie sign-in.

## Repository layout

- `plugins/<id>/manifest.json`: Plugin identity, capabilities, channels, network policy, and filters.
- `plugins/<id>/market.json`: Plugin Market card description, bilingual labels, and tags.
- `plugins/<id>/plugin.ts`: TypeScript entry module compiled directly by `moejs`.
- `plugins/<id>/icon.svg` and `icon.png`: Vector and `128x128` raster icons.
- `types/mydouyin-plugin.d.ts`: Global `host` bindings and hook type definitions.
- `dist/<id>-<version>.mdp`: Deterministic packaged plugin archives with SHA-256 verification.
- `index.json`: Generated Plugin Market index.

## Add or update a plugin

1. Create or edit `plugins/<id>/manifest.json`, `plugins/<id>/market.json`, and `plugins/<id>/plugin.ts`.
2. Bump `version` in `plugins/<id>/manifest.json` whenever you change packaged files.
3. Run the TypeScript check and MyDouyin runtime probe:

```bash
npx --yes --package typescript@5.7.3 tsc -p tsconfig.json --noEmit
mydouyin plugin verify --probe ./plugins/<id>
```

4. Rebuild `dist/*.mdp` and `index.json`:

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
