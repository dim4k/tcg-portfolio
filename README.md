<p align="center">
  <img src="public/img/favicon/favicon.svg" width="64" alt="">
</p>

<h1 align="center">TCG Portfolio</h1>

<p align="center">
  <a href="https://antoine.kim"><img src="https://img.shields.io/badge/demo-antoine.kim-f0532b" alt="Live demo"></a>
  <img src="https://img.shields.io/badge/vanilla-JS-f7df1e?logo=javascript&logoColor=black" alt="Vanilla JS">
  <img src="https://img.shields.io/badge/build_step-none-brightgreen" alt="No build step">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/dim4k/tcg-portfolio" alt="License"></a>
</p>

<p align="center">
  A portfolio you <b>collect</b>: open booster packs, flip holographic cards<br>
  and fill a binder, in plain HTML, CSS and JS.
</p>

<p align="center">
  <a href="https://antoine.kim"><b>🎴 Live demo → antoine.kim</b></a>
</p>

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/boosters.jpg" alt="Booster lobby"><br><sub><b>Pick a booster</b></sub></td>
    <td width="33%"><img src="docs/screenshots/slice.jpg" alt="Slicing a pack open"><br><sub><b>Slice it open</b></sub></td>
    <td width="33%"><img src="docs/screenshots/reveal.jpg" alt="Card reveal"><br><sub><b>Reveal the cards</b></sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/holo.jpg" alt="Rare holo card"><br><sub><b>Holo rares</b></sub></td>
    <td><img src="docs/screenshots/secret.jpg" alt="Secret rare card"><br><sub><b>Unlock the secret rare</b></sub></td>
    <td><img src="docs/screenshots/binder.jpg" alt="Binder"><br><sub><b>Fill the binder</b></sub></td>
  </tr>
</table>

## Features

- **Holographic cards** with foil, glitter and glare, tilting with the mouse or the phone's gyroscope.
- **Rarities**: rare ★, gold ★★ and secret ★★★ cards, each with its own finish and booster reveal.
- **Boosters**: slice a pack open, flip the cards one by one, watch them fly into your collection.
- **Binder**: a page-turning book with one tab per set, cards to pull out and handle full size.
- **Secret set**: see every card to unlock a hidden booster.
- **Deck navigation**: throw, scroll, arrow keys (Space or F to flip), a scrubber, and deep links to a card (`/#projects`) or a whole set (`/#after-hours`).
- **Sharing**: every card, and every opened set in the collection and the binder, has a share button: the phone's share sheet, or the link copied on a computer.
- **English & French**, accessible, responsive, and the collection survives in `localStorage`.

## Quick start

```bash
git clone https://github.com/dim4k/tcg-portfolio.git
cd tcg-portfolio
python -m http.server 8000   # any static server works
```

Open http://localhost:8000. ES modules need HTTP, so `file://` won't do.

Before pushing, `node tools/check.mjs` checks what is kept in sync by hand (preloads, picture copies,
French texts, script hashes, weights). GitHub Actions runs it too.

## Deploy

### Cloudflare Workers

[antoine.kim](https://antoine.kim) runs there, for free: every push to `main` is checked and deployed.

1. Cloudflare dashboard > *Workers & Pages* > *Create application* > import the repository.
2. Build command: `node tools/check.mjs`. Deploy command: `npx wrangler deploy`.
3. Give the Worker an address: its *Domains* tab, or, if the domain already points to a server that
   its subdomains rely on, a route `example.com/*` (*Workers Routes*, on the domain's page). A route
   leaves the DNS records alone.

[`wrangler.jsonc`](wrangler.jsonc) is the configuration, [`.assetsignore`](.assetsignore) says what is
served and [`_headers`](_headers) sets the caching and security headers.

### Anywhere else

Upload `index.html` and `public/` to any static host (GitHub Pages, Netlify, nginx, S3…).

[`tools/nginx.example.conf`](tools/nginx.example.conf) is a commented nginx configuration with the
caching, compression and security headers the site expects. Three things to know:

- **With your own server behind Cloudflare**, set *Browser Cache TTL* to "Respect Existing Headers".
  Otherwise it replaces `no-cache` with its own delay, and a visitor can get new and old scripts
  together after an update.
- **Unknown addresses should answer 404.** Serving `index.html` for everything, as single-page apps do,
  is not needed: cards are addressed after a `#`.
- **Inline scripts** are allowed by hash in the `Content-Security-Policy` at the top of `index.html`.
  After changing one, `node tools/check.mjs` prints the new hashes. Cloudflare Web
  Analytics is allowed too; any other script a host adds to the page will be blocked.

## Make it yours

Everything lives in [`public/js/config.js`](public/js/config.js). Cards are grouped in **sets**:
each set becomes a booster, a binder section and a slice of the deck.

```javascript
SETS: [
    {
        id: "base",
        code: "BS",                       // printed before collector numbers
        name: "Base Set",
        booster: { color: "#f0532b", highlight: "#ffd77a" },
        cards: [
            {
                theme: "fire",
                rarity: "rare",           // "rare" | "gold" | "secret"
                slug: "profile",          // antoine.kim/#profile
                header: { stage: "Professional Profile", name: "Your Name" },
                // A line can be a link: `href`, or `slug` for another card.
                back: { title: "…", items: [{ label: "…", text: "…" }] },
            },
        ],
    },
],
```

| What               | Where                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| French texts       | [`public/js/locales/fr.js`](public/js/locales/fr.js), anything missing falls back to English         |
| Themes             | `--bg-*` / `--color-*` in `public/css/modules/base.css` + a block in `public/css/components/tcg-card.css` |
| Physics            | `GYRO_SENSITIVITY`, `MOUSE_ROTATION_FACTOR`, `THROW_DISTANCE` in `config.js`                          |
| Pictures           | JPEG in `public/img`, plus AVIF (q≈52) and WebP (q≈76) copies, 800px wide                              |
| Share preview      | Screenshot `tools/og-image.html` at 1200×630 to `public/img/og-image.jpg`                             |

A set can also list `projects` instead of `cards`, or be marked `secret: true` to stay hidden until
every other card has been seen.

## License

MIT, by [Antoine Kim](https://antoine.kim). Fork it and make your own deck!
