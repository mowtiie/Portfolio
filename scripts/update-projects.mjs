// Refreshes the project list from the public GitHub repos.
// Usage: node scripts/update-projects.mjs [--cached]
// The site itself needs no build step: this only rewrites static HTML.
// The fetched repos are saved to data/projects.json. --cached renders from that file instead of calling the API.
//
// It fills the <!-- projects:start --> ... <!-- projects:end --> block in projects/index.html
// with the filters, the featured work and every other project, and the <!-- featured:start --> block
// in index.html with the featured work.

import { readFile, writeFile } from 'node:fs/promises';
import { escapeHtml, NEW_TAB_NOTE, renderIcon, replaceBlock } from './lib/html.mjs';

const USER = 'mowtiie';
const PROJECTS_PAGE = new URL('../projects/index.html', import.meta.url);
const HOME_PAGE = new URL('../index.html', import.meta.url);
const CACHE_FILE = new URL('../data/projects.json', import.meta.url);

// Repos that are not projects of their own: the profile README, this site, editor settings,
// and the website half of Faithfully, which is listed once under its app.
const EXCLUDE = new Set(['mowtiie', 'Portfolio', 'Neovim-Config', 'Faithfully-Web']);

// The projects shown large, with a screenshot, in this order.
// Their text is written by hand because it has to say more than the repo description.
const FEATURED = JSON.parse(await readFile(new URL('../data/featured-projects.json', import.meta.url), 'utf8'));

// Release assets that are the app itself, so signatures and mapping files aren't counted as downloads.
const APP_ASSET = /\.(apk|exe|msi|zip|appimage)$/i;

// Corrections for repos whose name, description or main language on GitHub doesn't read well here.
const OVERRIDES = JSON.parse(await readFile(new URL('../data/project-overrides.json', import.meta.url), 'utf8'));

// Application type, taken from the first rule whose topics match a repo.
const TYPES = [
  { slug: 'android-app', label: 'Android app', icon: 'smartphone', topics: ['android'] },
  { slug: 'discord-bot', label: 'Discord bot', icon: 'message', topics: ['discord-bot'] },
  { slug: 'desktop-app', label: 'Desktop app', icon: 'monitor', topics: ['desktop', 'gtk4', 'windows', 'linux'] },
  { slug: 'web-app', label: 'Web app', icon: 'globe', topics: ['website', 'aspnet-core', 'web-api', 'php'] },
  { slug: 'cli', label: 'Command-line tool', icon: 'terminal', topics: ['cli'] },
];
const OTHER = { slug: 'other', label: 'Other', icon: 'code' };

// Fewer stars than this say nothing useful, so they aren't shown.
const MIN_STARS = 10;

const slugify = (text) =>
  text.toLowerCase().replace(/#/g, '-sharp').replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const getType = (repo) =>
  TYPES.find((type) => type.topics.some((topic) => repo.topics?.includes(topic))) ?? OTHER;

const formatMonthYear = (iso) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

// Follows the Link header, because the API returns at most 100 items per page.
async function fetchAll(path) {
  const headers = { 'User-Agent': 'portfolio-update-projects' };
  // In GitHub Actions, the built-in token lifts the rate limit that shared runner addresses hit quickly.
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const items = [];
  let url = `https://api.github.com/${path}`;
  while (url) {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`GitHub API responded ${response.status}`);
    items.push(...(await response.json()));
    url = response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
  }
  return items;
}

async function fetchReleaseInfo(name) {
  const releases = await fetchAll(`repos/${USER}/${name}/releases?per_page=100`);
  const downloads = releases
    .flatMap((release) => release.assets)
    .filter((asset) => APP_ASSET.test(asset.name))
    .reduce((total, asset) => total + asset.download_count, 0);
  // Releases come newest first.
  const apk = releases
    .filter((release) => !release.prerelease)
    .flatMap((release) => release.assets)
    .find((asset) => asset.name.endsWith('.apk'));
  return { downloads, apk_url: apk?.browser_download_url };
}

// Keeps only the fields the page uses, so the cache stays small and its diffs stay readable.
async function fetchRepos() {
  const all = await fetchAll(`users/${USER}/repos?per_page=100&type=owner`);
  const repos = all
    .filter((repo) => !repo.fork && !repo.archived && !EXCLUDE.has(repo.name))
    // Most recently touched first.
    .sort((a, b) => b.pushed_at.localeCompare(a.pushed_at))
    .map(({ name, description, html_url, homepage, language, topics, stargazers_count, pushed_at }) =>
      ({ name, description, html_url, homepage, language, topics, stargazers_count, pushed_at }));
  for (const repo of repos) {
    if (FEATURED.some(({ name }) => name === repo.name)) Object.assign(repo, await fetchReleaseInfo(repo.name));
  }
  return repos;
}

async function loadRepos() {
  if (process.argv.includes('--cached')) return JSON.parse(await readFile(CACHE_FILE, 'utf8'));
  const repos = await fetchRepos();
  await writeFile(CACHE_FILE, `${JSON.stringify(repos, null, 2)}
`);
  return repos;
}

function toProject(repo) {
  const { language = repo.language ?? '', title = repo.name, description = repo.description } = OVERRIDES[repo.name] ?? {};
  return { repo: { ...repo, title, description }, type: getType(repo), language, languageSlug: language ? slugify(language) : '' };
}

function renderName({ title, html_url }, heading) {
  return `<${heading} class="project-name"><a href="${html_url}" target="_blank" rel="noopener">${escapeHtml(title)}${NEW_TAB_NOTE}</a></${heading}>`;
}

function renderMeta({ repo, type, language, featured }) {
  const stars = repo.stargazers_count;
  const starsMeta = stars >= MIN_STARS ? `\n          <span class="meta-stars">${renderIcon('star')}${stars} stars</span>` : '';
  // Rounded down, and only shown once it is large enough to mean something.
  const downloadsMeta = repo.downloads >= 100
    ? `\n          <span class="meta-downloads">${renderIcon('download')}${(Math.floor(repo.downloads / 100) * 100).toLocaleString('en-US')}+ downloads</span>`
    : '';
  // Only featured work: other repos' homepages aren't all demos.
  const demoLink = featured && repo.homepage
    ? `\n            <a class="project-link" href="${escapeHtml(repo.homepage)}" target="_blank" rel="noopener">${renderIcon('external-link')}Live demo<span class="visually-hidden"> of ${escapeHtml(repo.name)} (opens in a new tab)</span></a>`
    : '';
  const downloadLink = repo.apk_url
    ? `\n            <a class="project-link" href="${escapeHtml(repo.apk_url)}">${renderIcon('download')}Download for Android<span class="visually-hidden">: ${escapeHtml(repo.name)}</span></a>`
    : '';
  // Featured projects already name the language in their stack line.
  const languageMeta = featured ? '' : `\n          <span class="meta-language">${escapeHtml(language)}</span>`;
  const links = demoLink || downloadLink
    ? `\n          <span class="project-links">${demoLink}${downloadLink}\n          </span>`
    : '';
  return `<p class="project-meta">${links}
          <span class="meta-platform">${renderIcon(type.icon)}${type.label}</span>${languageMeta}${starsMeta}${downloadsMeta}
          <span>Updated <time datetime="${repo.pushed_at.slice(0, 10)}">${formatMonthYear(repo.pushed_at)}</time></span>
        </p>`;
}

const renderFilterData = ({ type, languageSlug }) => `data-platform="${type.slug}" data-language="${languageSlug}"`;

// The first row of screenshots is near the top of the page, so only the ones below it wait.
function renderFeatured(project, index, heading) {
  const { summary, stack, image } = project.featured;
  const lazyAttribute = index < 2 ? '' : ' loading="lazy"';
  return `      <li class="project project-feature" ${renderFilterData(project)}>
        <img class="project-shot" src="/assets/images/projects/${image.file}" alt="${escapeHtml(image.alt)}" width="800" height="450"${lazyAttribute}>
        ${renderName(project.repo, heading)}
        <p class="project-desc">${escapeHtml(summary)}</p>
        <p class="project-stack">${escapeHtml(stack)}</p>
        ${renderMeta(project)}
      </li>`;
}

function renderRow(project) {
  const { repo } = project;
  const description = repo.description ? `\n          <p class="project-desc">${escapeHtml(repo.description)}</p>` : '';
  return `      <li class="project project-row" ${renderFilterData(project)}>
        <div>
          ${renderName(repo, 'h3')}${description}
        </div>
        ${renderMeta(project)}
      </li>`;
}

function countValues(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

// A button that opens a menu of checkboxes.
function renderFilter(name, label, entries, labels) {
  const items = entries
    .map(([slug, count]) =>
      `          <label class="menu-item"><input type="checkbox" data-group="${name}" value="${slug}"><span class="menu-label">${escapeHtml(labels.get(slug))}</span><span class="menu-count">${count}</span></label>`)
    .join('\n');
  return `        <div class="filter">
          <button type="button" class="filter-button" id="filter-button-${name}" aria-expanded="false" aria-controls="menu-${name}">
            <span>${label}</span><span class="filter-count" hidden></span>
          </button>
          <div class="menu" id="menu-${name}" role="group" aria-labelledby="filter-button-${name}" hidden>
${items}
            <p class="menu-note" hidden></p>
          </div>
        </div>`;
}

function pickFeatured(projects) {
  return FEATURED.map((featured) => {
    const project = projects.find(({ repo }) => repo.name === featured.name);
    if (!project) throw new Error(`Featured repo '${featured.name}' is not in the project list.`);
    return { ...project, featured };
  });
}

// Everything else is ordered by stars. Ties keep the newest first.
function sortOtherProjects(projects) {
  return projects
    .filter(({ repo }) => !FEATURED.some(({ name }) => name === repo.name))
    .sort((a, b) => b.repo.stargazers_count - a.repo.stargazers_count);
}

function renderGroup(title, listClass, items) {
  return `<div class="project-group">
        <h2 class="project-group-title">${title}</h2>
      <ul class="${listClass}" role="list">
${items.join('\n')}
      </ul>
      </div>`;
}

function renderProjectsBlock(projects) {
  const labels = new Map();
  for (const { type, language, languageSlug } of projects) {
    labels.set(type.slug, type.label);
    if (language) labels.set(languageSlug, language);
  }
  const platformEntries = countValues(projects.map((item) => item.type.slug));
  const languageEntries = countValues(projects.filter((item) => item.language).map((item) => item.languageSlug));

  return `<div class="filters">
${renderFilter('platform', 'Platform', platformEntries, labels)}
${renderFilter('language', 'Language', languageEntries, labels)}
        <button type="button" class="filter-reset" hidden>Clear filters</button>
      </div>
      <p class="filter-status" role="status">${projects.length} projects</p>
      <p class="filter-empty" hidden>No projects match those filters. <button type="button" class="filter-clear">Clear filters</button></p>
      ${renderGroup('featured', 'project-list', pickFeatured(projects).map((project, index) => {
        const card = renderFeatured(project, index, 'h3');
        // Here the first screenshot is the largest thing in the first view.
        return index === 0 ? card.replace('<img ', '<img fetchpriority="high" ') : card;
      }))}
      ${renderGroup('more projects', 'project-rows', sortOtherProjects(projects).map(renderRow))}`;
}

function renderFeaturedBlock(projects) {
  return `<div class="section-head">
        <h2 class="section-title" id="work-title">featured projects</h2>
        <p class="section-more"><a href="/projects/">All ${projects.length} projects</a></p>
      </div>
      <ul class="project-list" role="list">
${pickFeatured(projects).map((project, index) => renderFeatured(project, index, 'h3')).join('\n')}
      </ul>`;
}

async function writeBlock(file, name, content) {
  await writeFile(file, replaceBlock(await readFile(file, 'utf8'), name, content));
}

const projects = (await loadRepos()).map(toProject);
await writeBlock(PROJECTS_PAGE, 'projects', renderProjectsBlock(projects));
await writeBlock(HOME_PAGE, 'featured', renderFeaturedBlock(projects));
console.log(`Wrote ${projects.length} projects`);
