// Lists Career Navigator scholarship listings whose details are due for re-verification.
// Reads SCH_DATES from public/career-navigator.html. Usage: node scripts/check-scholarship-dates.mjs [YYYY-MM-DD]
// Exit code 1 when any listing is past its review date, so it can run in CI or on a schedule.
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../public/career-navigator.html', import.meta.url), 'utf8');
const block = html.match(/var SCH_DATES = \{([\s\S]*?)\n\};/);
if (!block) { console.error('SCH_DATES not found'); process.exit(2); }
const checked = (html.match(/var SCH_CHECKED = '([\d-]+)'/) || [])[1];
const today = process.argv[2] ? new Date(process.argv[2] + 'T00:00:00') : new Date();
const rows = [...block[1].matchAll(/^\s*'(.+?)':\s*\{([^}]*)\}/gm)].map(m => ({
  name: m[1], kind: (m[2].match(/kind: '(\w+)'/) || [])[1], review: (m[2].match(/review: '([\d-]+)'/) || [])[1]
}));
const due = rows.filter(r => r.review && new Date(r.review + 'T00:00:00') <= today);
console.log(`Scholarship listings: ${rows.length} · last checked ${checked} · today ${today.toISOString().slice(0, 10)}`);
for (const r of rows.sort((a, b) => (a.review || '').localeCompare(b.review || ''))) {
  console.log(`${due.includes(r) ? 'RECHECK' : 'ok     '}  ${r.review || '----------'}  ${r.kind.padEnd(7)}  ${r.name}`);
}
if (due.length) { console.log(`\n${due.length} listing(s) need re-verification against their official pages.`); process.exit(1); }
