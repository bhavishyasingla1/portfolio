# Looking after the site

Detailed notes for changing the site. For a short introduction, see the [README](../README.md).

## Projects & Articles (generated pages)

`npm run dev` and `npm run build` first run `scripts/build-pages.js`, which writes:

| Output | Source | URL |
| --- | --- | --- |
| `ringping.html`, `rankkiwi.html`, `linkedinrank.html`, `aithisweek.html` | `src/config/projects.js` | `/ringping` … |
| `articles/index.html` (searchable list) | every `content/articles/*.md` | `/articles/` |
| `articles/<slug>.html` | `content/articles/<slug>.md` | `/articles/<slug>` |
| `public/sitemap.xml`, `public/feed.xml` | all of the above | |
| "Latest" link in the bottom-left Articles corner of `index.html` | newest article | |

**Write an article:** copy `content/articles/_template.md` to `content/articles/your-url.md`, fill in
`title`, `description`, `date` and `tags`, remove `draft: true`, and run `npm run dev`. Files starting
with `_` are never published. Article images go in `public/articles/images/`.

**Add a project:** add an entry to `src/config/projects.js`, its logo to `public/projects/`, and a row to the
Explore Projects list in `index.html`.

**Theme:** light/dark tokens live in `src/styles/variables.css`; the toggle is `src/ui/theme.js`.

---

## Email list (Google Sheet + Apps Script)

The sign-up box at the end of every article (and on the Articles page) posts to a Google Apps Script web app attached to the
**bhavishyasingla.com** Google Sheet. The code lives in `scripts/newsletter/Code.gs` (a copy of what's in
Extensions → Apps Script). The endpoint URL is `SIGNUP_ENDPOINT` in `scripts/build-pages.js`.

- **Sign-up:** adds a row to `Sheet1` with Status `Waiting` and sends one "confirm your email" message. Only after the
  person presses Confirm does Status become `Subscribed`, and they get the thank-you and Bhavishya a notification.
  Requests that don't come from an article page or `/contact` are refused, plus a honeypot field and rate limits.
- **Unsubscribe:** people reply to any email; set their **Status** cell to `Unsubscribed`.
- **After editing `Code.gs`:** paste it into Apps Script, then Deploy → Manage deployments → edit → *New version*
  (keeps the same URL).

## Share images

`scripts/og/render.js` draws a 1200×630 preview for every project and article into `public/og/` during the
page build. If an article has `image:` in its frontmatter, the photo appears on the right of its card and at
the top of the article. JPG, PNG or WebP all work.

## Contact form, topics and analytics consent

- **Contact form** (`/contact`): posts to the same Apps Script web app as the email sign-up. `handleContact_` in
  `scripts/newsletter/Code.gs` stores each message in a "Messages" sheet and emails it to you with Reply-To set to
  the sender. If the request fails, the page offers a ready-made email instead, so a message is never lost.
- **Article topics**: every article has exactly one `topic` from `ARTICLE_TOPICS` in `scripts/build-pages.js`
  (the filters on `/articles/`). `keywords` in the frontmatter are for search only and are never shown.
- **Video articles**: `{{youtube id="…" title="…" date="…" duration="PT33S" vertical="true"}}` renders a click-to-play
  card (9:16 for Shorts). Put the frame at `public/articles/images/yt-<id>.webp`. Covers for these articles are drawn by
  `scripts/illustrations/covers.js` (`npm run covers`) with the official logos in `scripts/illustrations/logos/`.
- **Analytics consent**: `public/consent.js` is the only place analytics loads from (home page, generated pages and
  the 3D worlds). It respects Global Privacy Control, asks first in Europe and the UK, and remembers the answer.

## Hero video

One transparent cut-out plays in both themes, so switching theme only changes the page behind it.
`hero-alpha.webm` (VP9 with alpha) is used by Chrome, Firefox and Android; `hero-alpha.mov` (HEVC with alpha)
by Safari and iPhone. A small inline script in `index.html` picks the right file before the page finishes loading.
Desktop files are 810×1440 and the `-mobile` ones 540×960. They are cached for a year, so bump `ver` in that
inline script (and the two poster preloads) whenever you replace them.

## Article illustrations

The chibi covers are drawn in code: `scripts/illustrations/chibi.js` is the character and
`scripts/illustrations/covers.js` builds one scene per article (`node scripts/illustrations/covers.js`).
Charts in articles use `{{bars ...}}` and videos use `{{youtube ...}}`; see the comments in `scripts/build-pages.js`.
