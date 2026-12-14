#!/usr/bin/env node
// Create an AACP™ Engage session from a JSON definition.
// Writes a SQL file (engage_* tables only) and prints the join code and the
// presenter key ONCE. Only the key's SHA-256 hash goes into the database.
//
//   node scripts/engage/create-session.mjs scripts/engage/claresholm-2026-12-15.json out.sql
//   npx wrangler d1 execute aacp-db --local  --file=out.sql   (local test)
//   npx wrangler d1 execute aacp-db --remote --file=out.sql   (production)
import { readFileSync, writeFileSync } from 'node:fs';
import { ENGAGE_SCHEMA_SQL, normQuestion, newSessionCode, newPresenterKey, sha256Hex } from '../../src/engage/engage-api.js';

const [defPath, outPath] = process.argv.slice(2);
if (!defPath || !outPath) { console.error('Usage: create-session.mjs <definition.json> <out.sql>'); process.exit(1); }
const def = JSON.parse(readFileSync(defPath, 'utf8'));

const q = s => `'${String(s).replace(/'/g, "''")}'`;
const code = newSessionCode();
const key = newPresenterKey();
const sid = crypto.randomUUID();
const now = new Date().toISOString();

if (!def.title || !Array.isArray(def.questions) || !def.questions.length) throw new Error('Definition needs a title and questions.');
const sql = [...ENGAGE_SCHEMA_SQL.map(s => s + ';')];
sql.push(`INSERT INTO engage_sessions (id, code, title, presenter_key_hash, active_question_id, show_results, status, created_at, updated_at)
  VALUES (${q(sid)}, ${q(code)}, ${q(def.title)}, ${q(await sha256Hex(key))}, NULL, 0, 'open', ${q(now)}, ${q(now)});`);
def.questions.forEach((x, i) => {
  const r = normQuestion(x);
  if (r.error) throw new Error(`Question ${i + 1}: ${r.error}`);
  sql.push(`INSERT INTO engage_questions (id, session_id, position, type, prompt, options, max_choices, created_at)
  VALUES (${q(crypto.randomUUID())}, ${q(sid)}, ${i}, ${q(r.q.type)}, ${q(r.q.prompt)}, ${r.q.options ? q(JSON.stringify(r.q.options)) : 'NULL'}, ${r.q.max}, ${q(now)});`);
});
writeFileSync(outPath, sql.join('\n') + '\n');

console.log(`Session:        ${def.title}`);
console.log(`Questions:      ${def.questions.length}`);
console.log(`Join code:      ${code}`);
console.log(`Participants:   https://<host>/engage?c=${code}`);
console.log(`Presenter:      https://<host>/engage-present?c=${code}#key=${key}`);
console.log(`Presenter key:  ${key}   (shown once — store it somewhere safe)`);
console.log(`SQL written to: ${outPath}`);
