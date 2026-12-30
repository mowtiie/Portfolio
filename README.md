# Personal portfolio

A small personal site with three pages: home, projects and awards.

🔗 **Live:** [mowtiie.cc](https://mowtiie.cc)

## Stack

- Plain HTML, CSS, and a small amount of JavaScript, with no build step and no framework
- [JetBrains Mono](https://www.jetbrains.com/lp/mono/), self-hosted in `assets/fonts/` under the OFL license
- Light and dark themes that follow the system, with a saved override from the toggle
- Deployed on [Vercel](https://vercel.com)

## Run locally

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Project list

The projects page and the featured projects on the home page are generated from my public GitHub repos by a Node script. The site itself stays static.

```bash
node scripts/update-projects.mjs
```

This needs Node 18 or newer. It fetches the repos, saves them to `data/projects.json`, and rewrites the project lists in `projects/index.html` and `index.html`. The featured projects and their text are in `data/featured-projects.json`, with screenshots in `assets/images/projects/`.

Each project's icon is picked by name in `PROJECT_ICONS` in the script, from the symbols in `assets/icons/symbols.svg`. A repo that isn't listed gets its platform's icon. The skills list on the home page is plain HTML in `index.html`.

To re-render from the saved data without calling the API:

```bash
node scripts/update-projects.mjs --cached
```

A daily GitHub Actions workflow (`.github/workflows/update-projects.yml`) runs the script and commits any change, which redeploys the site.

## License

[MIT](./LICENSE)
