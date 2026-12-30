// Refreshes the project list from the public GitHub repos.
// Usage: node scripts/update-projects.mjs [--cached]
// The site itself needs no build step: this only rewrites static HTML.
// The fetched repos are saved to data/projects.json. --cached renders from that file instead of calling the API.
//
// It fills the <!-- projects:start --> ... <!-- projects:end --> block in projects/index.html
// with the filters, the featured work and every other project, and the <!-- featured:start --> block
// in index.html with the featured work.

import { readFile, writeFile } from 'node:fs/promises';

const USER = 'mowtiie';
const PROJECTS_PAGE = new URL('../projects/index.html', import.meta.url);
const HOME_PAGE = new URL('../index.html', import.meta.url);
const CACHE_FILE = new URL('../data/projects.json', import.meta.url);

// Repos that are not projects (profile README, this site).
const EXCLUDE = new Set(['mowtiie', 'Portfolio']);

// The projects shown large, with a screenshot, in this order.
// Their text is written by hand because it has to say more than the repo description.
const FEATURED = JSON.parse(await readFile(new URL('../data/featured-projects.json', import.meta.url), 'utf8'));

// Release assets that are the app itself, so signatures and mapping files aren't counted as downloads.
const APP_ASSET = /\.(apk|exe|msi|zip|appimage)$/i;

// GitHub reports these repos by the language with the most bytes, which isn't the one they're written in.
const LANGUAGES = { CheckMate: 'C#' };

// Each icon says what its project is for. The names are symbols in assets/icons/symbols.svg.
// A repo that isn't listed gets its platform's symbol.
const PROJECT_ICONS = {
  Appareal: 'shirt',
  'Barangay-RMS': 'hall',
  Centsation: 'coins',
  CheckMate: 'checkbox',
  Dearest: 'journal',
  DueIt: 'calendar',
  EasyBank: 'bank',
  Faithful: 'pin',
  'Faithfully-App': 'pin',
  'Faithfully-Web': 'pin',
  FeedIt: 'rss',
  Flashback: 'cards',
  Harriet: 'robot',
  HubStock: 'truck',
  IReport: 'warning',
  Keyheimer: 'key',
  Mesgard: 'chat',
  'Neovim-Config': 'terminal',
  Pares: 'heart',
  Picsheaf: 'image',
  ReadMe: 'bookshelf',
  Resonate: 'wave',
  Saleling: 'tag',
  Spinebound: 'book',
  Ticketree: 'ticket',
  Writa: 'pen',
};

// Application type, taken from the first rule whose topics match a repo.
const TYPES = [
  { slug: 'android-app', symbol: 'phone', label: 'Android app', topics: ['android'] },
  { slug: 'discord-bot', symbol: 'chat', label: 'Discord bot', topics: ['discord-bot'] },
  { slug: 'desktop-app', symbol: 'desktop', label: 'Desktop app', topics: ['desktop', 'gtk4', 'windows', 'linux'] },
  { slug: 'web-app', symbol: 'web', label: 'Web app', topics: ['website', 'aspnet-core', 'web-api', 'php'] },
  { slug: 'cli', symbol: 'terminal', label: 'Command-line tool', topics: ['cli'] },
  { slug: 'config', symbol: 'code', label: 'Config', topics: ['dotfiles', 'neovim', 'neovim-config'] },
];
const OTHER = { slug: 'other', symbol: 'code', label: 'Other' };

// Projects with at least this many stars get a stronger star count.
const STARRED_AT = 10;

// Small outline icons for the filter pills. They are decorative, so the label does the talking.
const renderPillIcon = (paths) =>
  `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const PILL_ICONS = {
  platform: renderPillIcon('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
  language: renderPillIcon('<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>'),
};

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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

async function fetchDownloads(name) {
  const releases = await fetchAll(`repos/${USER}/${name}/releases?per_page=100`);
  return releases
    .flatMap((release) => release.assets)
    .filter((asset) => APP_ASSET.test(asset.name))
    .reduce((total, asset) => total + asset.download_count, 0);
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
    if (FEATURED.some(({ name }) => name === repo.name)) repo.downloads = await fetchDownloads(repo.name);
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
  const language = LANGUAGES[repo.name] ?? repo.language ?? '';
  return { repo, type: getType(repo), language, languageSlug: language ? slugify(language) : '' };
}

// Decorative, because the project name next to it says what this is.
function renderIcon({ name }, { symbol }) {
  return `<svg class="project-icon" width="28" height="28" aria-hidden="true"><use href="/assets/icons/symbols.svg#${PROJECT_ICONS[name] ?? symbol}"/></svg>`;
}

const NEW_TAB_NOTE = '<span class="visually-hidden"> (opens in a new tab)</span>';

function renderName({ name, html_url }, heading) {
  return `<${heading} class="project-name"><a href="${html_url}" target="_blank" rel="noopener">${escapeHtml(name)}${NEW_TAB_NOTE}</a></${heading}>`;
}

function renderMeta({ repo, type, language, featured }) {
  const stars = repo.stargazers_count;
  const starredClass = stars >= STARRED_AT ? ' is-starred' : '';
  const starsText = stars ? `${stars} ${stars === 1 ? 'star' : 'stars'}` : '';
  // Rounded down, and only shown once it is large enough to mean something.
  const downloadsMeta = repo.downloads >= 100
    ? `\n          <span class="meta-downloads">${(Math.floor(repo.downloads / 100) * 100).toLocaleString('en-US')}+ downloads</span>`
    : '';
  // Only featured work: other repos' homepages aren't all demos.
  const demoLink = featured && repo.homepage
    ? `\n          <a class="project-demo" href="${escapeHtml(repo.homepage)}" target="_blank" rel="noopener">Live demo<span class="visually-hidden"> of ${escapeHtml(repo.name)} (opens in a new tab)</span></a>`
    : '';
  return `<p class="project-meta">
          <span class="meta-platform">${type.label}</span>
          <span class="meta-language">${escapeHtml(language)}</span>
          <span class="meta-stars${starredClass}">${starsText}</span>${downloadsMeta}
          <span>Updated <time datetime="${repo.pushed_at.slice(0, 10)}">${formatMonthYear(repo.pushed_at)}</time></span>${demoLink}
        </p>`;
}

const renderFilterData = ({ type, languageSlug }) => `data-platform="${type.slug}" data-language="${languageSlug}"`;

// The first row of screenshots is near the top of the page, so only the ones below it wait.
function renderFeatured(project, index, heading) {
  const { summary, stack, image } = project.featured;
  const lazyAttribute = index < 2 ? '' : ' loading="lazy"';
  return `      <li class="project taped-card" ${renderFilterData(project)}>
        <img class="project-shot" src="/assets/images/projects/${image.file}" alt="${escapeHtml(image.alt)}" width="800" height="450"${lazyAttribute}>
        ${renderName(project.repo, heading)}
        <p class="project-desc">${escapeHtml(summary)}</p>
        <p class="project-stack">${escapeHtml(stack)}</p>
        ${renderMeta(project)}
      </li>`;
}

function renderRow(project) {
  const { repo, type } = project;
  const description = repo.description ? `\n          <p class="project-desc">${escapeHtml(repo.description)}</p>` : '';
  return `      <li class="project project-row" ${renderFilterData(project)}>
        ${renderIcon(repo, type)}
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

// A pill button that opens a menu of checkboxes.
function renderFilter(name, label, entries, labels) {
  const items = entries
    .map(([slug, count]) =>
      `          <label class="menu-item"><input type="checkbox" data-group="${name}" value="${slug}"><span class="menu-label">${escapeHtml(labels.get(slug))}</span><span class="menu-count">${count}</span></label>`)
    .join('\n');
  return `        <div class="filter">
          <button type="button" class="pill" id="pill-${name}" aria-expanded="false" aria-controls="menu-${name}">
            ${PILL_ICONS[name]}<span>${label}</span><span class="pill-count" hidden></span>
          </button>
          <div class="menu" id="menu-${name}" role="group" aria-labelledby="pill-${name}" hidden>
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
  return `<ul class="project-list" role="list">
${pickFeatured(projects).map((project, index) => renderFeatured(project, index, 'h3')).join('\n')}
      </ul>
      <p class="section-more"><a href="/projects/">All ${projects.length} projects</a></p>`;
}

async function replaceBlock(file, name, content) {
  const start = `<!-- ${name}:start -->`;
  const end = `<!-- ${name}:end -->`;
  const html = await readFile(file, 'utf8');
  const startIndex = html.indexOf(start);
  const endIndex = html.indexOf(end);
  if (startIndex === -1 || endIndex === -1) {
    throw new Error(`Add ${start} and ${end} markers to ${file.pathname} first.`);
  }
  await writeFile(file, `${html.slice(0, startIndex + start.length)}\n      ${content}\n      ${html.slice(endIndex)}`);
}

const projects = (await loadRepos()).map(toProject);
await replaceBlock(PROJECTS_PAGE, 'projects', renderProjectsBlock(projects));
await replaceBlock(HOME_PAGE, 'featured', renderFeaturedBlock(projects));
console.log(`Wrote ${projects.length} projects`);
