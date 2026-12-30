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

// A marker one screen tall at the top of the page tells us when it has scrolled out of view,
// so there is no scroll listener. Both elements are created here, so the page needs no markup for them.
function addBackToTop() {
  const scrollMarker = document.createElement('div');
  scrollMarker.className = 'scroll-marker';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'back-to-top';
  // Narrow screens show only the arrow; the label stays for screen readers.
  button.innerHTML = '<span aria-hidden="true">&uarr;</span><span class="back-to-top-label">Back to top</span>';
  document.body.append(scrollMarker, button);

  new IntersectionObserver(([entry]) => {
    const isVisible = !entry.isIntersecting;
    button.classList.toggle('is-visible', isVisible);
    // Keyboard users can scroll away (Home) while the button has focus; a hidden button would drop it.
    if (!isVisible && button === document.activeElement) {
      document.querySelector('.site-nav a')?.focus({ preventScroll: true });
    }
  }).observe(scrollMarker);

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  button.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reducedMotionQuery.matches ? 'auto' : 'smooth' });
  });
}

addBackToTop();
