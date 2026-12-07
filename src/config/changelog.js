// Changelog data — newest release first.
// Each entry's `key` maps to translation keys under `changelog.releases.<key>`
// in the locale files (cs/en). Use an underscore in the key (not a dot),
// because i18next treats "." as a nesting separator.
//
// To ship a new version:
//   1. Bump APP_VERSION in ./version.js (and package.json).
//   2. Prepend a new entry here.
//   3. Add the matching `changelog.releases.<key>` block to both locale files.
export const CHANGELOG = [
  {
    version: '1.9',
    date: '2026-12-07',
    key: 'v1_9',
  },
  {
    version: '1.8',
    date: '2026-11-01',
    key: 'v1_8',
  },
  {
    version: '1.7',
    date: '2026-10-30',
    key: 'v1_7',
  },
  {
    version: '1.6',
    date: '2026-10-26',
    key: 'v1_6',
  },
  {
    version: '1.5',
    date: '2026-10-06',
    key: 'v1_5',
  },
  {
    version: '1.4',
    date: '2026-08-06',
    key: 'v1_4',
  },
  {
    version: '1.3',
    date: '2026-07-24',
    key: 'v1_3',
  },
  {
    version: '1.2',
    date: '2026-07-10',
    key: 'v1_2',
  },
  {
    version: '1.1',
    date: '2026-06-29',
    key: 'v1_1',
  },
  {
    version: '1.0',
    date: '2026-06-19',
    key: 'v1_0',
  },
];
