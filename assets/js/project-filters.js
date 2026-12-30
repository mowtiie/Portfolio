// Platform and language filters for the project list.
// The list is plain HTML, so without JavaScript every project is still visible.

const filters = document.querySelector('.filters');

if (filters) {
  const GROUPS = ['platform', 'language'];

  const main = document.getElementById('main');
  const groups = [...document.querySelectorAll('.project-group')];
  const statusLine = document.querySelector('.filter-status');
  const emptyState = document.querySelector('.filter-empty');
  const resetButton = filters.querySelector('.filter-reset');
  const filterEls = [...filters.querySelectorAll('.filter')];
  const boxes = [...filters.querySelectorAll('input[type="checkbox"]')];
  const rows = [...document.querySelectorAll('.project')];

  const readSelection = () => Object.fromEntries(GROUPS.map((group) =>
    [group, new Set(boxes.filter((box) => box.dataset.group === group && box.checked).map((box) => box.value))]));

  // A row carries its choices as data-platform and data-language.
  const passes = (row, selection, skipGroup) =>
    GROUPS.every((group) => group === skipGroup || selection[group].size === 0 || selection[group].has(row.dataset[group]));

  function updateOptions(selection) {
    for (const box of boxes) {
      const { group } = box.dataset;
      // What this box would add, based on the other group's current choice.
      const count = rows.filter((row) => passes(row, selection, group) && row.dataset[group] === box.value).length;
      box.closest('.menu-item').querySelector('.chip-count').textContent = count;
      box.disabled = count === 0 && !box.checked;
    }
  }

  function updatePills(selection) {
    for (const filter of filterEls) {
      const pill = filter.querySelector('.pill');
      const badge = pill.querySelector('.pill-count');
      const total = selection[filter.querySelector('input').dataset.group].size;
      pill.toggleAttribute('data-active', total > 0);
      badge.hidden = total === 0;
      badge.textContent = total;

      // Say why options are greyed out.
      const note = filter.querySelector('.menu-note');
      const greyed = [...filter.querySelectorAll('input')].some((box) => box.disabled);
      note.textContent = greyed ? 'Greyed options would show nothing with your other choice.' : '';
      note.hidden = !greyed;
    }
  }

  // Keeps the choices in the address, so a reload or a shared link shows the same list.
  function saveToUrl(selection) {
    const params = new URLSearchParams(GROUPS.flatMap((group) => [...selection[group]].map((value) => [group, value])));
    history.replaceState(null, '', params.size ? `?${params}` : location.pathname);
  }

  function update() {
    const selection = readSelection();
    for (const row of rows) row.hidden = !passes(row, selection);
    // A group with nothing left to show would leave its heading alone on the page.
    for (const group of groups) group.hidden = !group.querySelector('.project:not([hidden])');
    updateOptions(selection);
    updatePills(selection);

    // With a single platform chosen, every project would show the same platform.
    main.toggleAttribute('data-platform-filtered', selection.platform.size === 1);

    const shown = rows.filter((row) => !row.hidden).length;
    const narrowed = GROUPS.some((group) => selection[group].size > 0);
    statusLine.textContent = narrowed ? `showing ${shown} of ${rows.length} projects` : `${rows.length} projects`;
    emptyState.hidden = shown > 0;
    resetButton.hidden = !narrowed;
    saveToUrl(selection);
  }

  function clearAll() {
    for (const box of boxes) box.checked = false;
    update();
  }

  function setMenuOpen(filter, open) {
    filter.querySelector('.pill').setAttribute('aria-expanded', String(open));
    filter.querySelector('.menu').hidden = !open;
  }

  function closeMenus(except) {
    for (const filter of filterEls) if (filter !== except) setMenuOpen(filter, false);
  }

  filters.addEventListener('click', (event) => {
    const pill = event.target.closest('.filter .pill');
    if (pill) {
      const filter = pill.closest('.filter');
      const opening = pill.getAttribute('aria-expanded') !== 'true';
      closeMenus(filter);
      setMenuOpen(filter, opening);
    }
    if (event.target.closest('.filter-reset')) clearAll();
  });

  filters.addEventListener('change', update);

  emptyState.addEventListener('click', (event) => {
    if (event.target.closest('.filter-clear')) clearAll();
  });

  // Clicking anywhere else closes an open menu.
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.filter')) closeMenus();
  });

  filters.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const filter = event.target.closest('.filter');
    if (!filter || filter.querySelector('.menu').hidden) return;
    setMenuOpen(filter, false);
    filter.querySelector('.pill').focus();
  });

  // Tabbing out of a menu closes it. A click on its own label moves focus to nowhere for a moment,
  // so only a move to another element counts.
  filters.addEventListener('focusout', (event) => {
    const filter = event.target.closest('.filter');
    if (filter && event.relatedTarget && !filter.contains(event.relatedTarget)) setMenuOpen(filter, false);
  });

  // Start from the choices in the address, if there are any.
  const params = new URLSearchParams(location.search);
  for (const box of boxes) box.checked = params.getAll(box.dataset.group).includes(box.value);
  update();
}
