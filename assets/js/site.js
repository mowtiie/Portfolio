const schemeMeta = document.querySelector('meta[name="color-scheme"]');
const themeToggle = document.getElementById('theme-toggle');
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

const SYSTEM_SCHEME = 'light dark';

function getRenderedScheme() {
  if (schemeMeta.content === 'dark' || schemeMeta.content === 'light') return schemeMeta.content;
  return darkQuery.matches ? 'dark' : 'light';
}

function applyScheme(override) {
  schemeMeta.content = override ?? SYSTEM_SCHEME;
}

if (themeToggle && schemeMeta) {
  themeToggle.addEventListener('click', () => {
    const targetScheme = getRenderedScheme() === 'dark' ? 'light' : 'dark';
    const systemScheme = darkQuery.matches ? 'dark' : 'light';

    // Matching the system means undoing an override; don't pin it.
    const override = targetScheme === systemScheme ? null : targetScheme;
    applyScheme(override);

    try {
      if (override) localStorage.setItem('color-scheme', override);
      else localStorage.removeItem('color-scheme');
    } catch {}
  });

  window.addEventListener('storage', (event) => {
    if (event.key === 'color-scheme' || event.key === null) applyScheme(event.newValue);
  });
}
