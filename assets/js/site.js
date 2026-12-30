const schemeMeta = document.querySelector('meta[name="color-scheme"]');
const themeToggle = document.getElementById('theme-toggle');
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

const SYSTEM_SCHEME = 'light dark';

function getRenderedScheme() {
  if (schemeMeta.content === 'dark' || schemeMeta.content === 'light') return schemeMeta.content;
  return darkQuery.matches ? 'dark' : 'light';
}

// Animates from the old page state to the new one where the browser can and the visitor allows motion.
// project-filters.js uses it too.
function updateWithTransition(update) {
  if (!document.startViewTransition || reducedMotionQuery.matches) {
    update();
    return null;
  }
  const transition = document.startViewTransition(update);
  // A newer change skips the animation but not the update, so there is nothing to report.
  transition.ready.catch(() => {});
  return transition;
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
    updateWithTransition(() => applyScheme(override));

    try {
      if (override) localStorage.setItem('color-scheme', override);
      else localStorage.removeItem('color-scheme');
    } catch {}
  });

  window.addEventListener('storage', (event) => {
    if (event.key === 'color-scheme' || event.key === null) applyScheme(event.newValue);
  });
}
