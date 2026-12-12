#!/usr/bin/env node
// Create an AACP™ Engage session from a JSON definition.
// Writes a SQL file (engage_* tables only) and prints the join code and the
// presenter key ONCE. Only the key's SHA-256 hash goes into the database.
//
//   node scripts/engage/create-session.mjs scripts/engage/claresholm-2026-12-15.json out.sql
//   npx wrangler d1 execute aacp-db --local  --file=out.sql   (local test)
//   npx wrangler d1 execute aacp-db --remote --file=out.sql   (production)
import { readFileSync, writeFileSync } from 'node:fs';
import { ENGAGE_SCHEMA_SQL, ENGAGE_TYPES, sha256Hex } from '../../src/engage/engage-api.js';

const [defPath, outPath] = process.argv.slice(2);
if (!defPath || !outPath) { console.error('Usage: create-session.mjs <definition.json> <out.sql>'); process.exit(1); }
const def = JSON.parse(readFileSync(defPath, 'utf8'));

const q = s => `'${String(s).replace(/'/g, "''")}'`;
const rand = n => { const b = new Uint8Array(n); crypto.getRandomValues(b); return b; };
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
const code = [...rand(6)].map(b => ALPHA[b % ALPHA.length]).join('');
const key = Buffer.from(rand(24)).toString('base64url');
const sid = crypto.randomUUID();
const now = new Date().toISOString();

if (!def.title || !Array.isArray(def.questions) || !def.questions.length) throw new Error('Definition needs a title and questions.');
const sql = [...ENGAGE_SCHEMA_SQL.map(s => s + ';')];
sql.push(`INSERT INTO engage_sessions (id, code, title, presenter_key_hash, active_question_id, show_results, status, created_at, updated_at)
  VALUES (${q(sid)}, ${q(code)}, ${q(def.title)}, ${q(await sha256Hex(key))}, NULL, 0, 'open', ${q(now)}, ${q(now)});`);
def.questions.forEach((x, i) => {
  if (!ENGAGE_TYPES.has(x.type)) throw new Error(`Question ${i + 1}: unknown type ${x.type}`);
  if (x.type === 'choice' && !(x.options?.length >= 2)) throw new Error(`Question ${i + 1}: a poll needs at least two options`);
  const max = x.type === 'choice' ? Math.max(1, Math.min(x.maxChoices || 1, x.options.length)) : 1;
  sql.push(`INSERT INTO engage_questions (id, session_id, position, type, prompt, options, max_choices, created_at)
  VALUES (${q(crypto.randomUUID())}, ${q(sid)}, ${i}, ${q(x.type)}, ${q(x.prompt)}, ${x.options ? q(JSON.stringify(x.options)) : 'NULL'}, ${max}, ${q(now)});`);
});
writeFileSync(outPath, sql.join('\n') + '\n');

console.log(`Session:        ${def.title}`);
console.log(`Questions:      ${def.questions.length}`);
console.log(`Join code:      ${code}`);
console.log(`Participants:   https://<host>/engage?c=${code}`);
console.log(`Presenter:      https://<host>/engage-present?c=${code}#key=${key}`);
console.log(`Presenter key:  ${key}   (shown once — store it somewhere safe)`);
console.log(`SQL written to: ${outPath}`);
