// Competition levels, lowest first. The official names mean little outside STI, so each has a plain one.
const PLAIN_NAMES = { local: 'school', cluster: 'regional', national: 'national' };

export const LEVELS = Object.keys(PLAIN_NAMES);

export const getPlainLevel = (level) => PLAIN_NAMES[level] ?? level;

export function getFullLevel(level) {
  const plainName = getPlainLevel(level);
  return plainName === level ? level : `${plainName} (${level})`;
}
