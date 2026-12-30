// Writes the facts in data/profile.json into the home and awards pages.
// Usage: node scripts/update-profile.mjs [--check]
// --check writes nothing and fails when a page no longer matches the data.
//
// An empty list renders no markup, so a section only appears once it has an entry.

import { readFile, writeFile } from 'node:fs/promises';
import { escapeHtml, NEW_TAB_NOTE, replaceBlock } from './lib/html.mjs';

const HOME_PAGE = new URL('../index.html', import.meta.url);
const AWARDS_PAGE = new URL('../awards/index.html', import.meta.url);
const PROFILE_FILE = new URL('../data/profile.json', import.meta.url);

// Results that count towards the record at the top of the awards page.
const RECORD_RESULTS = ['Champion', 'Qualifier'];
const LEVELS = ['local', 'cluster', 'national'];

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

const renderExternalLink = (url, text) =>
  `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}${NEW_TAB_NOTE}</a>`;

const renderTime = (value, text) => `<time datetime="${value}">${text}</time>`;

const formatDate = (isoDate, options) =>
  new Date(isoDate).toLocaleString('en-US', { ...options, timeZone: 'UTC' });

// Months are written "2026-06"; a missing end means it is still going.
const renderMonth = (month) => renderTime(month, formatDate(month, { month: 'short', year: 'numeric' }));

const renderDay = (day) => renderTime(day, formatDate(day, { month: 'short', day: 'numeric', year: 'numeric' }));

const renderPeriod = (start, end, render) => `${render(start)}–${end ? render(end) : 'present'}`;

function renderRow(label, detail, detailClass = 'row-detail date-range') {
  return `        <li>
          <span>${label}</span>
          <span class="leader" aria-hidden="true"></span>
          <span class="${detailClass}">${detail}</span>
        </li>`;
}

function renderSection(id, title, body, hasAnchor = false) {
  return `<section${hasAnchor ? ` id="${id}"` : ''} aria-labelledby="${id}-title">
      <h2 class="section-title" id="${id}-title">${title}</h2>
${body}
    </section>`;
}

const renderRows = (rows) => `      <ul class="rows" role="list">
${rows.join('\n')}
      </ul>`;

function renderExperience(jobs) {
  if (!jobs.length) return '';
  const rows = jobs.map(({ title, organization, start, end }) =>
    renderRow(`${escapeHtml(title)}, ${escapeHtml(organization)}`, renderPeriod(start, end, renderMonth)));
  return renderSection('experience', 'experience', renderRows(rows), true);
}

function renderCertifications(certifications) {
  if (!certifications.length) return '';
  const rows = certifications.map(({ title, issuer, date, url }) => {
    const name = url ? renderExternalLink(url, title) : escapeHtml(title);
    return renderRow(`${name}, ${escapeHtml(issuer)}`, renderMonth(date));
  });
  return renderSection('certifications', 'certifications', renderRows(rows), true);
}

function renderEducation(schools) {
  const renderYear = (year) => renderTime(year, year);
  const rows = schools.map(({ title, school, start, end }) =>
    renderRow(`${escapeHtml(title)}, ${escapeHtml(school)}`, renderPeriod(start, end, renderYear)));
  return renderSection('education', 'education', renderRows(rows), true);
}

function renderSkills(groups) {
  const lists = groups.map(({ group, items }) => `      <h3 class="skill-group-title">${escapeHtml(group)}</h3>
      <ul class="skill-list" role="list">
${items.map(({ name, icon }) =>
    `        <li><svg width="18" height="18" aria-hidden="true"><use href="/assets/icons/symbols.svg#${icon}"/></svg>${escapeHtml(name)}</li>`).join('\n')}
      </ul>`);
  return renderSection('skills', 'skills', lists.join('\n'));
}

// The record lists each kind of win once, with the years it happened, lowest level first.
function collectRecord({ years }) {
  const record = new Map();
  for (const { year, rounds } of [...years].reverse()) {
    for (const { level, result } of rounds) {
      if (!RECORD_RESULTS.includes(result)) continue;
      const key = `${level}|${result}`;
      if (!record.has(key)) record.set(key, { level, result, years: [] });
      record.get(key).years.push(year);
    }
  }
  return [...record.values()].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
}

function describeTimes(count) {
  const words = ['once', 'twice', 'three times', 'four times', 'five times'];
  return words[count - 1] ?? `${count} times`;
}

function describeRecord(competition) {
  const phrases = collectRecord(competition).map(({ level, result, years }) =>
    result === 'Champion' ? `${level} champion ${describeTimes(years.length)}` : `a ${level} qualifier`);
  return phrases.length > 1 ? `${phrases.slice(0, -1).join(', ')} and ${phrases.at(-1)}` : phrases[0] ?? '';
}

function renderAwardsSummary({ competitions, awards }) {
  if (!competitions.length && !awards.length) return '';
  const paragraphs = competitions.map((competition) => {
    const record = describeRecord(competition);
    return `      <p class="section-intro">${escapeHtml(competition.summary)}${record ? `: ${record}` : ''}. ${escapeHtml(competition.role)}</p>`;
  });
  const body = `${paragraphs.join('\n')}
      <p class="section-more"><a href="/awards/">All results</a></p>`;
  return renderSection('awards', 'awards', body);
}

function renderRound({ level, result, date, venue }) {
  const wonClass = result === 'Champion' ? ' is-won' : '';
  return `            <li class="round${wonClass}">
              <p class="round-level">${level}</p>
              <p class="round-result">${escapeHtml(result)}</p>
              <p class="round-detail">${renderDay(date)}<br>${escapeHtml(venue)}</p>
            </li>`;
}

function renderAwardYear({ year, app, rounds }) {
  let built = '';
  if (app) {
    const name = app.url ? renderExternalLink(app.url, app.name) : escapeHtml(app.name ?? '');
    built = `\n          <p class="award-year-app">We built ${name ? `${name}, ` : ''}${escapeHtml(app.description)}.</p>`;
  }
  return `        <li class="award-year taped-card">
          <h3 class="award-year-title">${year}</h3>${built}
          <ol class="rounds" role="list">
${rounds.map(renderRound).join('\n')}
          </ol>
        </li>`;
}

function renderCompetition(competition) {
  const { id, name, intro, years } = competition;
  const about = intro.map((text) => `      <p class="section-intro">${escapeHtml(text)}</p>`).join('\n');
  const rows = collectRecord(competition).map(({ level, result, years: wonYears }) => renderRow(
    result === 'Champion' ? `Champion, ${level} level` : `${capitalize(level)} qualifier`,
    wonYears.map((year) => `<span class="date-range">${year}</span>`).join(', '),
    'row-detail'));
  const list = `      <ol class="award-year-list" role="list" reversed>
${years.map(renderAwardYear).join('\n')}
      </ol>`;
  return [
    renderSection(id, escapeHtml(name), about),
    rows.length ? renderSection(`${id}-record`, 'record', renderRows(rows)) : '',
    renderSection(`${id}-years`, 'by year', list),
  ].filter(Boolean).join('\n\n    ');
}

function renderOtherAwards(awards) {
  if (!awards.length) return '';
  const rows = awards.map(({ title, issuer, date }) =>
    renderRow(`${escapeHtml(title)}, ${escapeHtml(issuer)}`, renderMonth(date)));
  return renderSection('other-awards', 'other awards', renderRows(rows));
}

function renderHome(html, profile) {
  const sections = [
    renderAwardsSummary(profile),
    renderSkills(profile.skills),
    renderEducation(profile.education),
    renderCertifications(profile.certifications),
  ].filter(Boolean).join('\n\n    ');
  const withExperience = replaceBlock(html, 'experience', renderExperience(profile.experience), '    ');
  return replaceBlock(withExperience, 'profile', sections, '    ');
}

function renderAwardsPage(html, { competitions, awards }) {
  const sections = [...competitions.map(renderCompetition), renderOtherAwards(awards)].filter(Boolean).join('\n\n    ');
  return replaceBlock(html, 'awards', sections, '    ');
}

const profile = JSON.parse(await readFile(PROFILE_FILE, 'utf8'));
const isCheck = process.argv.includes('--check');

for (const [file, render] of [[HOME_PAGE, renderHome], [AWARDS_PAGE, renderAwardsPage]]) {
  const html = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
  const updated = render(html, profile);
  if (updated === html) continue;
  if (isCheck) {
    console.error(`${file.pathname} doesn't match data/profile.json. Run node scripts/update-profile.mjs.`);
    process.exitCode = 1;
  } else {
    await writeFile(file, updated);
    console.log(`Updated ${file.pathname}`);
  }
}
