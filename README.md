# bhavishyasingla.com

**My personal website: projects, articles, a newsletter and three 3D worlds you can walk and drive in.**

**[Visit bhavishyasingla.com](https://bhavishyasingla.com)**

![Home page with the words Figuring Things Out](docs/screenshots/home.jpg)

## What is on it

| Page | What you find |
|---|---|
| [Projects](https://bhavishyasingla.com) | Ring Ping, Rank Kiwi, LinkedInRank and AI This Week |
| [Articles](https://bhavishyasingla.com/articles/) | What I learn while building with AI |
| [AI This Week](https://bhavishyasingla.com/aithisweek) | My free weekly newsletter |
| [3D worlds](https://bhavishyasingla.com/worlds/) | A room, an endless landscape and a car playground |

## Run it on your computer

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
git clone --depth 1 https://github.com/bhavishyasingla1/portfolio.git
cd portfolio
npm install
npm run dev
```

Open `http://localhost:5173`.

| Command | What it does |
|---|---|
| `npm run dev` | Builds the pages and starts the site on your computer |
| `npm run build` | Makes the final site in `dist/` |
| `npm run build:experiences` | Rebuilds the three 3D worlds |
| `npm run audit:seo` | Checks titles, sitemap and page codes |

## Where things are

| Path | What it holds |
|---|---|
| `content/articles/` | Articles, written in Markdown |
| `src/config/projects.js` | Project pages |
| `src/styles/` | Colours and design, light and dark |
| `scripts/build-pages.js` | Turns articles and projects into web pages |
| `worker/` | The small Cloudflare Worker that serves the site |
| `experiences/` | Source of the 3D worlds |

More detail on adding articles, the sign-up form and share images is in [docs/maintaining.md](docs/maintaining.md).

## Preview a change before publishing

| What changed | What to run from the repository root | What to check |
| --- | --- | --- |
| An article or project | `npm run build`, then `npm run preview` | Open the page from the index, refresh its direct URL and check the share image. |
| A 3D experience | `npm run build:all`, then `npm run preview` | Enter the world from the site and follow the route back. |

The regular build regenerates pages and runs Vite. Only `build:all` rebuilds the experiences before that step. If an article edit disappears on the next build, make the change in [the Markdown source](content/articles/) and rebuild. See [the maintenance guide](docs/maintaining.md) for the publishing checklist.

## Built with

Vite, plain JavaScript and CSS, Three.js for the 3D worlds, and Cloudflare Workers for hosting. A push to `main` goes live through GitHub Actions.

## Credits

The three 3D worlds are the work of [Bruno Simon](https://github.com/brunosimon), adapted for this site: [My Room in 3D](https://github.com/brunosimon/my-room-in-3d), [Infinite World](https://github.com/brunosimon/infinite-world) and [Folio 2019](https://github.com/brunosimon/folio-2019) (MIT License).

---

Made by [Bhavishya Singla](https://bhavishyasingla.com). I build things with AI and show you how. [GitHub](https://github.com/bhavishyasingla1) · [LinkedIn](https://www.linkedin.com/in/bhavishyasingla1/)
