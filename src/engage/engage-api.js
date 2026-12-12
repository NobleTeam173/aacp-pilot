// ── AACP™ Engage — live stakeholder engagement (word cloud, poll, open-ended) ──
// Self-contained: its own engage_* tables, created on first use. It never reads
// or writes users, Career Navigator (navigator_*) or any other existing table.
// Participants are anonymous: a random id kept in their browser, no account.
// Presenters hold a per-session key; only its SHA-256 hash is stored.

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const TYPES = new Set(['wordcloud', 'choice', 'open']);
const CODE_RE = /^[A-Z0-9]{4,8}$/;
const PID_RE = /^[A-Za-z0-9_-]{16,48}$/;
const MAX_WORDS = 3, MAX_WORD = 30, MAX_OPEN = 500;

export const ENGAGE_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS engage_sessions (
    id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
    presenter_key_hash TEXT NOT NULL, active_question_id TEXT,
    show_results INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS engage_questions (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL, position INTEGER NOT NULL,
    type TEXT NOT NULL, prompt TEXT NOT NULL, options TEXT, max_choices INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS engage_responses (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL, question_id TEXT NOT NULL,
    participant_id TEXT NOT NULL, value TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, UNIQUE (question_id, participant_id))`,
  `CREATE INDEX IF NOT EXISTS idx_engage_q_session ON engage_questions (session_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_engage_r_question ON engage_responses (question_id)`,
  `CREATE INDEX IF NOT EXISTS idx_engage_r_session ON engage_responses (session_id)`,
];

let schemaReady = null;
export function ensureEngageSchema(db) {
  if (!schemaReady) {
    schemaReady = db.batch(ENGAGE_SCHEMA_SQL.map(sql => db.prepare(sql))).catch(e => { schemaReady = null; throw e; });
  }
  return schemaReady;
}

const out = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
const fail = (error, status = 400) => out({ error }, status);

export async function sha256Hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function parseOptions(q) {
  try { return q.options ? JSON.parse(q.options) : []; } catch { return []; }
}
function publicQuestion(q, index, total) {
  return q && { id: q.id, type: q.type, prompt: q.prompt, options: parseOptions(q), maxChoices: q.max_choices, number: index + 1, total };
}

// Aggregate one question's responses into what the screen shows.
async function results(db, q, { includeHidden = false } = {}) {
  const rows = (await db.prepare(
    `SELECT id, value, hidden, created_at FROM engage_responses WHERE question_id = ? ORDER BY created_at DESC LIMIT 2000`
  ).bind(q.id).all()).results ?? [];
  const count = rows.length;
  if (q.type === 'choice') {
    const opts = parseOptions(q), tally = opts.map(() => 0);
    for (const r of rows) { let v; try { v = JSON.parse(r.value); } catch { continue; } for (const i of [].concat(v)) if (tally[i] !== undefined) tally[i]++; }
    return { count, tally };
  }
  if (q.type === 'wordcloud') {
    const m = new Map();
    for (const r of rows) {
      if (r.hidden) continue;
      let words; try { words = JSON.parse(r.value); } catch { continue; }
      for (const w of [].concat(words)) {
        const k = String(w).toLowerCase();
        const e = m.get(k) || { word: String(w), n: 0 }; e.n++; m.set(k, e);
      }
    }
    return { count, words: [...m.values()].sort((a, b) => b.n - a.n).slice(0, 80) };
  }
  const list = rows.filter(r => includeHidden || !r.hidden).slice(0, 300)
    .map(r => ({ id: r.id, text: r.value, hidden: !!r.hidden, at: r.created_at }));
  return { count, responses: list };
}

async function loadSession(db, code) {
  if (!CODE_RE.test(code)) return null;
  return db.prepare(`SELECT * FROM engage_sessions WHERE code = ?`).bind(code).first();
}
async function loadQuestions(db, sessionId) {
  return (await db.prepare(`SELECT * FROM engage_questions WHERE session_id = ? ORDER BY position`).bind(sessionId).all()).results ?? [];
}
async function presenterOk(request, session) {
  const key = request.headers.get('X-Presenter-Key') || '';
  if (!key || !session) return false;
  return (await sha256Hex(key)) === session.presenter_key_hash;
}

// Clean a participant's answer for this question type; returns stored JSON/text or an error.
function cleanValue(q, value) {
  if (q.type === 'choice') {
    const n = parseOptions(q).length;
    const picks = [...new Set([].concat(value).map(Number))].filter(i => Number.isInteger(i) && i >= 0 && i < n);
    if (!picks.length) return { error: 'Choose an option.' };
    if (picks.length > q.max_choices) return { error: `Choose up to ${q.max_choices}.` };
    return { v: JSON.stringify(picks) };
  }
  if (q.type === 'wordcloud') {
    const words = [].concat(value).map(w => String(w ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_WORD)).filter(Boolean).slice(0, MAX_WORDS);
    if (!words.length) return { error: 'Enter at least one word.' };
    return { v: JSON.stringify(words) };
  }
  const text = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_OPEN);
  if (!text) return { error: 'Write a response first.' };
  return { v: text };
}

function csvCell(v) {
  const s = String(v ?? '');
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function exportCsv(db, session, questions) {
  const rows = (await db.prepare(
    `SELECT question_id, participant_id, value, hidden, created_at FROM engage_responses WHERE session_id = ? ORDER BY created_at`
  ).bind(session.id).all()).results ?? [];
  const qmap = new Map(questions.map((q, i) => [q.id, { q, n: i + 1 }]));
  // Anonymous participant numbers, stable within this export only.
  const anon = new Map();
  const lines = [['question_number', 'question_type', 'question', 'participant', 'response', 'hidden_by_presenter', 'submitted_at_utc'].map(csvCell).join(',')];
  for (const r of rows) {
    const e = qmap.get(r.question_id); if (!e) continue;
    if (!anon.has(r.participant_id)) anon.set(r.participant_id, `P${anon.size + 1}`);
    let resp = r.value;
    try {
      if (e.q.type === 'choice') resp = JSON.parse(r.value).map(i => parseOptions(e.q)[i]).join('; ');
      else if (e.q.type === 'wordcloud') resp = JSON.parse(r.value).join('; ');
    } catch { /* keep raw */ }
    lines.push([e.n, e.q.type, e.q.prompt, anon.get(r.participant_id), resp, r.hidden ? 'yes' : 'no', r.created_at].map(csvCell).join(','));
  }
  const name = `engage-${session.code}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response('﻿' + lines.join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' },
  });
}

// Returns a Response for /engage/api/* paths, or null if the path is not Engage's.
export async function handleEngage(request, env, path) {
  if (!path.startsWith('/engage/api/')) return null;
  const db = env.DB;
  await ensureEngageSchema(db);
  const parts = path.slice('/engage/api/'.length).split('/');
  const [scope, rawCode, action] = parts;
  const code = String(rawCode || '').toUpperCase();
  const session = await loadSession(db, code);
  if (!session) return fail('Session not found. Check the code and try again.', 404);
  const now = new Date().toISOString();

  // ── Participant ─────────────────────────────────────────────────────────
  if (scope === 's' && !action && request.method === 'GET') {
    const pid = new URL(request.url).searchParams.get('pid') || '';
    const qs = await loadQuestions(db, session.id);
    const idx = qs.findIndex(q => q.id === session.active_question_id);
    const q = session.status === 'open' && idx >= 0 ? qs[idx] : null;
    let answered = null, res = null;
    if (q && PID_RE.test(pid)) {
      const row = await db.prepare(`SELECT value FROM engage_responses WHERE question_id = ? AND participant_id = ?`).bind(q.id, pid).first();
      answered = row ? row.value : null;
    }
    if (q && session.show_results) res = await results(db, q);
    return out({ title: session.title, status: session.status, question: publicQuestion(q, idx, qs.length), answered, showResults: !!session.show_results, results: res });
  }
  if (scope === 's' && action === 'respond' && request.method === 'POST') {
    if (session.status !== 'open') return fail('This session has closed.', 409);
    let b; try { b = await request.json(); } catch { return fail('Invalid request.'); }
    if (!PID_RE.test(String(b.pid || ''))) return fail('Invalid participant id.');
    if (b.questionId !== session.active_question_id) return fail('That question is no longer open. The screen will update.', 409);
    const q = await db.prepare(`SELECT * FROM engage_questions WHERE id = ? AND session_id = ?`).bind(b.questionId, session.id).first();
    if (!q) return fail('Question not found.', 404);
    const c = cleanValue(q, b.value);
    if (c.error) return fail(c.error);
    const r = await db.prepare(
      `INSERT INTO engage_responses (id, session_id, question_id, participant_id, value, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (question_id, participant_id) DO NOTHING`
    ).bind(crypto.randomUUID(), session.id, q.id, b.pid, c.v, now).run();
    if (!r.meta?.changes) return fail('You have already answered this question.', 409);
    return out({ ok: true });
  }

  // ── Presenter (per-session key) ─────────────────────────────────────────
  if (scope === 'p') {
    if (!(await presenterOk(request, session))) return fail('Presenter key not recognised.', 403);
    const qs = await loadQuestions(db, session.id);

    if (!action && request.method === 'GET') {
      const counts = new Map(((await db.prepare(
        `SELECT question_id, COUNT(*) AS n FROM engage_responses WHERE session_id = ? GROUP BY question_id`
      ).bind(session.id).all()).results ?? []).map(r => [r.question_id, r.n]));
      const people = (await db.prepare(`SELECT COUNT(DISTINCT participant_id) AS n FROM engage_responses WHERE session_id = ?`).bind(session.id).first())?.n ?? 0;
      const active = qs.find(q => q.id === session.active_question_id) || null;
      return out({
        title: session.title, code: session.code, status: session.status,
        activeQuestionId: session.active_question_id, showResults: !!session.show_results, participants: people,
        questions: qs.map((q, i) => ({ ...publicQuestion(q, i, qs.length), responses: counts.get(q.id) || 0 })),
        results: active ? await results(db, active, { includeHidden: true }) : null,
      });
    }
    if (action === 'export.csv' && request.method === 'GET') return exportCsv(db, session, qs);
    if (action === 'control' && request.method === 'POST') {
      let b; try { b = await request.json(); } catch { return fail('Invalid request.'); }
      const set = (sql, ...v) => db.prepare(`UPDATE engage_sessions SET ${sql}, updated_at = ? WHERE id = ?`).bind(...v, now, session.id).run();
      switch (b.action) {
        case 'activate':
          if (b.questionId !== null && !qs.some(q => q.id === b.questionId)) return fail('Question not found.', 404);
          await set('active_question_id = ?, show_results = 0', b.questionId); break;
        case 'show': await set('show_results = 1'); break;
        case 'hide': await set('show_results = 0'); break;
        case 'close': await set(`status = 'closed'`); break;
        case 'open': await set(`status = 'open'`); break;
        case 'hideResponse':
        case 'unhideResponse':
          await db.prepare(`UPDATE engage_responses SET hidden = ? WHERE id = ? AND session_id = ?`)
            .bind(b.action === 'hideResponse' ? 1 : 0, String(b.responseId || ''), session.id).run(); break;
        case 'clearQuestion':
          if (!qs.some(q => q.id === b.questionId)) return fail('Question not found.', 404);
          await db.prepare(`DELETE FROM engage_responses WHERE question_id = ? AND session_id = ?`).bind(b.questionId, session.id).run(); break;
        default: return fail('Unknown action.');
      }
      return out({ ok: true });
    }
  }
  return fail('Not found.', 404);
}

export { TYPES as ENGAGE_TYPES };
