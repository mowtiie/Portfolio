// Refreshes the project ledger from your public GitHub repos.
// Usage: node scripts/update-projects.mjs [--cached]
// The site itself needs no build step: this only rewrites static HTML.
// The fetched repos are saved to scripts/projects.json. --cached renders from that file instead of calling the API.
//
// It fills the <!-- projects:start --> ... <!-- projects:end --> block in commits/index.html
// with the ledger and its filters, and the <!-- featured:start --> block in index.html
// with the selected projects.

import { readFile, writeFile } from 'node:fs/promises';

const USER = 'mowtiie';
const PROJECTS_PAGE = new URL('../commits/index.html', import.meta.url);
const HOME_PAGE = new URL('../index.html', import.meta.url);
const CACHE_FILE = new URL('./projects.json', import.meta.url);

// Repos that are not projects (profile README, this site).
const EXCLUDE = new Set(['mowtiie', 'Portfolio']);

// Repos shown as "featured projects" on the home page, in this order.
const FEATURED = ['Barangay-RMS', 'Saleling', 'Spinebound'];

// Each icon says what its project is for. The names are symbols in icons/symbols.svg.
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
  { slug: 'web-app', symbol: 'web', label: 'Web app', topics: ['website', 'aspnet-core', 'web-api'] },
  { slug: 'config', symbol: 'code', label: 'Config', topics: ['dotfiles', 'neovim', 'neovim-config'] },
];
const OTHER = { slug: 'other', symbol: 'code', label: 'Other' };

// Projects with at least this many stars get a stronger star count.
const STARRED_AT = 10;

// Small outline icons for the filter pills. They are decorative, so the label does the talking.
const icon = (paths) =>
  `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const ICONS = {
  platform: icon('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
  language: icon('<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>'),
};

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const slugify = (text) =>
  text.toLowerCase().replace(/#/g, '-sharp').replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const typeOf = (repo) =>
  TYPES.find((type) => type.topics.some((topic) => repo.topics?.includes(topic))) ?? OTHER;

const monthYear = (iso) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).toLowerCase();

// The API returns at most 100 repos per page and links to the next page in the Link header.
async function fetchAllRepos() {
  const headers = { 'User-Agent': 'portfolio-update-projects' };
  // In GitHub Actions, the built-in token lifts the rate limit that shared runner addresses hit quickly.
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const repos = [];
  let url = `https://api.github.com/users/${USER}/repos?per_page=100&type=owner`;
  while (url) {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`GitHub API responded ${response.status}`);
    repos.push(...(await response.json()));
    url = response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
  }
  return repos;
}

// Keeps only the fields the page uses, so the cache stays small and its diffs stay readable.
async function fetchRepos() {
  const repos = await fetchAllRepos();
  return repos
    .filter((repo) => !repo.fork && !repo.archived && !EXCLUDE.has(repo.name))
    // Most recently touched first.
    .sort((a, b) => b.pushed_at.localeCompare(a.pushed_at))
    .map(({ name, description, html_url, language, topics, stargazers_count, pushed_at }) =>
      ({ name, description, html_url, language, topics, stargazers_count, pushed_at }));
}

async function loadRepos() {
  if (process.argv.includes('--cached')) return JSON.parse(await readFile(CACHE_FILE, 'utf8'));
  const repos = await fetchRepos();
  await writeFile(CACHE_FILE, `${JSON.stringify(repos, null, 2)}
`);
  return repos;
}

function toProject(repo) {
  const language = repo.language ?? '';
  return { repo, type: typeOf(repo), language, languageSlug: language ? slugify(language) : '' };
}

// Decorative, because the project name below it says what this is.
function renderIcon({ name }, { symbol }) {
  return `<svg class="project-icon" width="28" height="28" aria-hidden="true"><use href="/icons/symbols.svg#${PROJECT_ICONS[name] ?? symbol}"/></svg>`;
}

function renderItem({ repo, type, language, languageSlug }, heading) {
  const description = repo.description ? `\n        <p class="project-desc">${escapeHtml(repo.description)}</p>` : '';
  const stars = repo.stargazers_count;
  const starred = stars >= STARRED_AT ? ' is-starred' : '';
  const starsText = stars ? `${stars} ${stars === 1 ? 'star' : 'stars'}` : '';
  return `      <li class="project note" data-platform="${type.slug}" data-language="${languageSlug}">
        ${renderIcon(repo, type)}
        <${heading} class="project-name"><a href="${repo.html_url}" target="_blank" rel="noopener">${escapeHtml(repo.name)}<span class="visually-hidden"> (opens in a new tab)</span></a></${heading}>${description}
        <p class="project-meta">
          <span class="meta-platform">${type.label}</span>
          <span class="meta-language">${escapeHtml(language)}</span>
          <span class="meta-stars${starred}">${starsText}</span>
          <time class="meta-date" datetime="${repo.pushed_at.slice(0, 10)}">${monthYear(repo.pushed_at)}</time>
        </p>
      </li>`;
}

function countBy(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

// A pill button that opens a menu of checkboxes.
function renderFilter(name, label, entries, labels) {
  const items = entries
    .map(([slug, count]) =>
      `          <label class="menu-item"><input type="checkbox" data-group="${name}" value="${slug}"><span class="menu-label">${escapeHtml(labels.get(slug))}</span><span class="chip-count">${count}</span></label>`)
    .join('\n');
  return `        <div class="filter">
          <button type="button" class="pill" id="pill-${name}" aria-expanded="false" aria-controls="menu-${name}">
            ${ICONS[name]}<span>${label}</span><span class="pill-count" hidden></span>
          </button>
          <div class="menu" id="menu-${name}" role="group" aria-labelledby="pill-${name}" hidden>
${items}
            <p class="menu-note" hidden></p>
          </div>
        </div>`;
}

function pickFeatured(projects) {
  return FEATURED.map((name) => {
    const project = projects.find(({ repo }) => repo.name === name);
    if (!project) throw new Error(`Featured repo '${name}' is not in the project list.`);
    return project;
  });
}

// The commits page leads with the featured work, then by stars. Ties keep the newest first.
function rankProjects(projects) {
  const featured = pickFeatured(projects);
  const others = projects.filter((project) => !featured.includes(project));
  return [...featured, ...others.sort((a, b) => b.repo.stargazers_count - a.repo.stargazers_count)];
}

function renderProjectsBlock(projects) {
  const labels = new Map();
  for (const { type, language, languageSlug } of projects) {
    labels.set(type.slug, type.label);
    if (language) labels.set(languageSlug, language);
  }
  const platformEntries = countBy(projects.map((item) => item.type.slug));
  const languageEntries = countBy(projects.filter((item) => item.language).map((item) => item.languageSlug));

  return `<div class="filters">
${renderFilter('platform', 'Platform', platformEntries, labels)}
${renderFilter('language', 'Language', languageEntries, labels)}
        <button type="button" class="filter-reset" hidden>Clear filters</button>
      </div>
      <p class="filter-status" role="status">${projects.length} projects</p>
      <p class="filter-empty" hidden>No projects match those filters. <button type="button" class="filter-clear">Clear filters</button></p>
      <ul class="project-list" role="list">
${rankProjects(projects).map((project) => renderItem(project, 'h2')).join('\n')}
      </ul>`;
}

function renderFeaturedBlock(projects) {
  return `<ul class="project-list" role="list">
${pickFeatured(projects).map((project) => renderItem(project, 'h3')).join('\n')}
      </ul>
      <p class="section-more"><a href="/commits/">all ${projects.length} projects</a></p>`;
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
