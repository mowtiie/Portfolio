export const NEW_TAB_NOTE = '<span class="visually-hidden"> (opens in a new tab)</span>';

export const renderIcon = (name) =>
  `<svg class="icon" aria-hidden="true"><use href="/assets/icons/icons.svg#${name}"/></svg>`;

export const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Swaps what is between <!-- name:start --> and <!-- name:end -->.
export function replaceBlock(html, name, content, indent = '      ') {
  const start = `<!-- ${name}:start -->`;
  const end = `<!-- ${name}:end -->`;
  const startIndex = html.indexOf(start);
  const endIndex = html.indexOf(end);
  if (startIndex === -1 || endIndex === -1) throw new Error(`Add ${start} and ${end} markers first.`);
  const body = content ? `\n${indent}${content}` : '';
  return `${html.slice(0, startIndex + start.length)}${body}\n${indent}${html.slice(endIndex)}`;
}
