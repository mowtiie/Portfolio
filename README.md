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

This needs Node 18 or newer. It fetches the repos, saves them to `data/projects.json`, and rewrites the project lists in `projects/index.html` and `index.html`. The featured projects and their text are in `data/featured-projects.json`, with screenshots in `assets/images/projects/`. `data/project-overrides.json` corrects names, descriptions and languages that don't read well on GitHub.

The skills list on the home page comes from `data/profile.json`.

To re-render from the saved data without calling the API:

```bash
node scripts/update-projects.mjs --cached
```

A daily GitHub Actions workflow (`.github/workflows/update-projects.yml`) runs the script and commits any change, which redeploys the site.

## Personal facts

Experience, certifications, awards, skills and education are kept in `data/profile.json`. Write them into the pages with:

```bash
node scripts/update-profile.mjs
```

A section with no entries isn't shown. Entries are listed in the order they appear in the file, so add new ones at the top. `--check` fails when a page no longer matches the data.

## Resume and CV

```bash
node scripts/build-documents.mjs
```

This builds `documents/resume.pdf` and `documents/cv.pdf` with the installed Chrome (set `CHROME_PATH` if it isn't in the default Windows location). Facts come from `data/`, contact links from the home page, and wording only the documents use from `documents/content.json`. That folder is not committed.

## License

The source code is [MIT](./LICENSE) licensed. The text, images, resume, CV and personal details are all rights reserved.
