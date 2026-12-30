// Builds documents/resume.pdf and documents/cv.pdf with the installed Chrome.
// Usage: node scripts/build-documents.mjs
//
// Facts come from data/profile.json and data/projects.json, contact links from the home page,
// and wording only the documents use from documents/content.json.
// documents/ is kept out of git, so drafts and private details are never published by accident.

import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { escapeHtml } from './lib/html.mjs';
import { getFullLevel, getPlainLevel } from './lib/levels.mjs';

const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ROOT = new URL('../', import.meta.url);

const readText = (path) => readFile(new URL(path, ROOT), 'utf8');
const readJson = async (path) => JSON.parse(await readText(path));

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

const formatMonth = (date) =>
  new Date(date).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

const formatPeriod = (start, end, format = String) => `${format(start)} – ${end ? format(end) : 'present'}`;

const renderLink = (url, text) => `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;

const renderSection = (title, body) => (body ? `<section><h2>${title}</h2>${body}</section>` : '');

const renderList = (items) => (items.length ? `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>` : '');

const renderEntry = (title, detail, date, bullets = []) => `<article>
  <h3><span>${escapeHtml(title)}${detail ? `, <i>${escapeHtml(detail)}</i>` : ''}</span><span class="entry-date">${escapeHtml(date)}</span></h3>
  ${renderList(bullets.map(escapeHtml))}
</article>`;

// The same links the home page shows, so they are only maintained there.
function readContact(homePage) {
  const find = (pattern) => {
    const match = homePage.match(pattern)?.[1];
    if (!match) throw new Error(`The home page has nothing matching ${pattern}`);
    return match;
  };
  const email = find(/href="mailto:([^"]+)"/);
  const site = find(/<link rel="canonical" href="([^"]+)"/);
  const github = find(/href="(https:\/\/github\.com\/[^"/]+)"/);
  const linkedIn = find(/href="(https:\/\/linkedin\.com\/in\/[^"]+)"/);
  const shorten = (url) => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');
  return {
    name: find(/<h1[^>]*>([^<]+)<\/h1>/),
    links: [renderLink(`mailto:${email}`, email), ...[site, linkedIn, github].map((url) => renderLink(url, shorten(url)))],
  };
}

// Keeps numbers that change, such as downloads, out of the handwritten text.
function fillNumbers(text, repo) {
  const numbers = {
    downloads: (Math.floor((repo?.downloads ?? 0) / 100) * 100).toLocaleString('en-US'),
    stars: repo?.stargazers_count,
  };
  return text.replace(/\{(downloads|stars)\}/g, (_, name) => numbers[name]);
}

function renderProjects(projects, repos) {
  return projects.map(({ repo, title, role, period, bullets }) => {
    const data = repos.find(({ name }) => name === repo);
    if (!data) throw new Error(`'${repo}' is not in data/projects.json.`);
    return renderEntry(title, role, period, bullets.map((bullet) => fillNumbers(bullet, data)));
  }).join('');
}

function renderExperience(jobs) {
  return jobs.map(({ title, organization, start, end, highlights = [] }) =>
    renderEntry(title, organization, formatPeriod(start, end, formatMonth), highlights)).join('');
}

// "I led my team" reads as "Led my team" in a document.
const dropSubject = (sentence) => capitalize(sentence.replace(/^I /, ''));

// The resume sums up each competition in one line.
function summarizeCompetition({ name, role, years }) {
  const wins = new Map();
  for (const { rounds } of [...years].reverse()) {
    for (const { level, result, date } of rounds) {
      if (result !== 'Champion' && result !== 'Qualifier') continue;
      const label = `${capitalize(getPlainLevel(level))} ${result}`;
      if (!wins.has(label)) wins.set(label, []);
      wins.get(label).push(formatMonth(date));
    }
  }
  const results = [...wins].map(([label, dates]) => `${label} (${dates.join(', ')})`).join('; ');
  return renderEntry(capitalize(name), '', '', [`${results}.`, dropSubject(role)]);
}

// The CV lists every round.
function listCompetition({ name, role, years }) {
  // The role comes first, so it can't end up alone on the next page.
  return `<p>${escapeHtml(dropSubject(role))}</p>` + years.map(({ year, app, rounds }) => renderEntry(
    `${capitalize(name)} ${year}`,
    app ? [app.name, app.description].filter(Boolean).join(', ') : '',
    '',
    rounds.map(({ level, result, date, venue }) => `${capitalize(getFullLevel(level))}: ${result}, ${venue}, ${formatMonth(date)}`),
  )).join('');
}

const renderSkills = (groups) => groups.map(({ group, items }) =>
  `<p><b>${escapeHtml(capitalize(group))}:</b> ${escapeHtml(items.join(', '))}</p>`).join('');

const renderCredentials = (entries) => entries.map(({ title, issuer, date }) =>
  renderEntry(title, issuer, formatMonth(date))).join('');

const renderEducation = (schools) => schools.map(({ title, school, start, end }) =>
  renderEntry(school, title, formatPeriod(start, end))).join('');

function renderDocument({ kind, profile, content, repos, contact }) {
  const isResume = kind === 'resume';
  const projects = isResume ? content.projects.filter((project) => project.isOnResume) : content.projects;
  const renderCompetition = isResume ? summarizeCompetition : listCompetition;
  // The download count in the summary belongs to the app with the most downloads.
  const mostDownloaded = [...repos].sort((a, b) => (b.downloads ?? 0) - (a.downloads ?? 0))[0];

  const sections = [
    renderSection('Summary', `<p>${escapeHtml(fillNumbers(content.summary, mostDownloaded))}</p>`),
    renderSection('Skills', renderSkills(profile.skills)),
    renderSection('Experience', renderExperience(profile.experience)),
    renderSection('Projects', renderProjects(projects, repos)),
    renderSection('Achievements',
      profile.competitions.map(renderCompetition).join('') + renderCredentials(profile.awards)),
    renderSection('Certifications', renderCredentials(profile.certifications)),
    renderSection('Education', renderEducation(isResume ? profile.education.slice(0, 1) : profile.education)),
  ];

  return `<!DOCTYPE html>
<html lang="en">
<meta charset="utf-8">
<title>${escapeHtml(contact.name)}, ${isResume ? 'Resume' : 'CV'}</title>
<link rel="stylesheet" href="../scripts/document.css">
<header>
  <h1>${escapeHtml(contact.name)}</h1>
  <p>${[escapeHtml(content.location), ...contact.links].join(' | ')}</p>
</header>
${sections.join('\n')}
</html>
`;
}

// Chrome writes one "/Type /Page" object per page.
const countPages = async (file) => (await readFile(file, 'latin1')).match(/\/Type\s*\/Page\b/g)?.length ?? 0;

async function printPdf(kind, html) {
  const page = new URL(`documents/${kind}.html`, ROOT);
  const pdf = new URL(`documents/${kind}.pdf`, ROOT);
  await writeFile(page, html);
  await promisify(execFile)(CHROME,
    ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${fileURLToPath(pdf)}`, page.href]);
  return countPages(pdf);
}

const data = {
  profile: await readJson('data/profile.json'),
  content: await readJson('documents/content.json'),
  repos: await readJson('data/projects.json'),
  contact: readContact(await readText('index.html')),
};

for (const kind of ['resume', 'cv']) {
  const pageCount = await printPdf(kind, renderDocument({ kind, ...data }));
  console.log(`documents/${kind}.pdf: ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`);
  if (kind === 'resume' && pageCount > 1) {
    console.error('The resume must fit one page. Shorten documents/content.json or show fewer projects.');
    process.exitCode = 1;
  }
}
