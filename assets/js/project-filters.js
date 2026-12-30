// The project list is plain HTML, so without JavaScript every project is still visible.

const filterBar = document.querySelector('.filters');

if (filterBar) {
  const GROUPS = ['platform', 'language'];

  const main = document.getElementById('main');
  const projectGroups = [...document.querySelectorAll('.project-group')];
  const status = document.querySelector('.filter-status');
  const emptyState = document.querySelector('.filter-empty');
  const resetButton = filterBar.querySelector('.filter-reset');
  const filters = [...filterBar.querySelectorAll('.filter')];
  const checkboxes = [...filterBar.querySelectorAll('input[type="checkbox"]')];
  const projects = [...document.querySelectorAll('.project')];

  const readSelection = () => Object.fromEntries(GROUPS.map((group) =>
    [group, new Set(checkboxes.filter((box) => box.dataset.group === group && box.checked).map((box) => box.value))]));

  // A project carries its choices as data-platform and data-language.
  const matchesSelection = (project, selection, skippedGroup) =>
    GROUPS.every((group) =>
      group === skippedGroup || selection[group].size === 0 || selection[group].has(project.dataset[group]));

  function updateOptions(selection) {
    for (const box of checkboxes) {
      const { group } = box.dataset;
      // What this box would add, based on the other group's current choice.
      const optionCount = projects.filter((project) =>
        matchesSelection(project, selection, group) && project.dataset[group] === box.value).length;
      box.closest('.menu-item').querySelector('.menu-count').textContent = optionCount;
      box.disabled = optionCount === 0 && !box.checked;
    }
  }

  function updateButtons(selection) {
    for (const filter of filters) {
      const button = filter.querySelector('.filter-button');
      const badge = button.querySelector('.filter-count');
      const selectedCount = selection[filter.querySelector('input').dataset.group].size;
      button.toggleAttribute('data-active', selectedCount > 0);
      badge.hidden = selectedCount === 0;
      badge.textContent = selectedCount;

      const menuNote = filter.querySelector('.menu-note');
      const hasDisabledOption = [...filter.querySelectorAll('input')].some((box) => box.disabled);
      menuNote.textContent = hasDisabledOption ? 'Greyed options would show nothing with your other choice.' : '';
      menuNote.hidden = !hasDisabledOption;
    }
  }

  // Keeps the choices in the address, so a reload or a shared link shows the same list.
  function saveToUrl(selection) {
    const query = new URLSearchParams(GROUPS.flatMap((group) => [...selection[group]].map((value) => [group, value])));
    history.replaceState(null, '', query.size ? `?${query}` : location.pathname);
  }

  function updateList() {
    const selection = readSelection();
    for (const project of projects) project.hidden = !matchesSelection(project, selection);
    // A group with nothing left to show would leave its heading alone on the page.
    for (const group of projectGroups) group.hidden = !group.querySelector('.project:not([hidden])');
    updateOptions(selection);
    updateButtons(selection);
    main.toggleAttribute('data-platform-filtered', selection.platform.size === 1);

    const shownCount = projects.filter((project) => !project.hidden).length;
    const isFiltered = GROUPS.some((group) => selection[group].size > 0);
    status.textContent = isFiltered
      ? `showing ${shownCount} of ${projects.length} projects`
      : `${projects.length} projects`;
    emptyState.hidden = shownCount > 0;
    resetButton.hidden = !isFiltered;
    saveToUrl(selection);
  }

  let latestTransition = null;

  const nameProjects = (isNamed) => projects.forEach((project, index) => {
    project.style.viewTransitionName = isNamed ? `project-${index}` : '';
  });

  // Projects are only named while they move, so page navigation doesn't animate them one by one.
  function animateList() {
    nameProjects(true);
    const transition = updateWithTransition(updateList);
    latestTransition = transition;
    if (!transition) {
      nameProjects(false);
      return;
    }
    // A newer change takes over the names, so only the last one removes them.
    transition.finished.finally(() => {
      if (latestTransition === transition) nameProjects(false);
    });
  }

  function clearFilters() {
    for (const box of checkboxes) box.checked = false;
    animateList();
  }

  function setMenuOpen(filter, isOpen) {
    filter.querySelector('.filter-button').setAttribute('aria-expanded', String(isOpen));
    filter.querySelector('.menu').hidden = !isOpen;
  }

  function closeMenus(except) {
    for (const filter of filters) if (filter !== except) setMenuOpen(filter, false);
  }

  filterBar.addEventListener('click', (event) => {
    const button = event.target.closest('.filter .filter-button');
    if (button) {
      const filter = button.closest('.filter');
      const isOpening = button.getAttribute('aria-expanded') !== 'true';
      closeMenus(filter);
      setMenuOpen(filter, isOpening);
    }
    if (event.target.closest('.filter-reset')) clearFilters();
  });

  filterBar.addEventListener('change', animateList);

  emptyState.addEventListener('click', (event) => {
    if (event.target.closest('.filter-clear')) clearFilters();
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.filter')) closeMenus();
  });

  filterBar.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const filter = event.target.closest('.filter');
    if (!filter || filter.querySelector('.menu').hidden) return;
    setMenuOpen(filter, false);
    filter.querySelector('.filter-button').focus();
  });

  // Tabbing out of a menu closes it. A click on its own label moves focus to nowhere for a moment,
  // so only a move to another element counts.
  filterBar.addEventListener('focusout', (event) => {
    const filter = event.target.closest('.filter');
    if (filter && event.relatedTarget && !filter.contains(event.relatedTarget)) setMenuOpen(filter, false);
  });

  const query = new URLSearchParams(location.search);
  for (const box of checkboxes) box.checked = query.getAll(box.dataset.group).includes(box.value);
  updateList();
}
