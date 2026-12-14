// ── AACP™ Engage — live stakeholder engagement ──────────────────────────────
// Question types: word cloud, multiple choice, open-ended, rating scale, ranking.
// Self-contained: its own engage_* tables, created on first use. It never reads
// or writes users, Career Navigator (navigator_*) or any other existing table.
// Participants are anonymous: a random id kept in their browser, no account.
// Presenters hold a per-session key; only its SHA-256 hash is stored.
//
// How each type uses engage_questions.options / max_choices:
//   choice   options = labels,              max_choices = how many may be picked
//   rating   options = [low label, high],   max_choices = scale size (2–10)
//   ranking  options = items to rank,       max_choices = how many to rank (top N)
//   wordcloud / open: neither is used.

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const TYPES = new Set(['wordcloud', 'choice', 'open', 'rating', 'ranking']);
const CODE_RE = /^[A-Z0-9]{4,8}$/;
const PID_RE = /^[A-Za-z0-9_-]{16,48}$/;
const MAX_WORDS = 3, MAX_WORD = 30, MAX_OPEN = 500;
const MAX_PROMPT = 300, MAX_OPTION = 120, MAX_OPTIONS = 12, MAX_QUESTIONS = 40, MAX_TITLE = 160;
const CODE_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L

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
  // Questions whose results the presenter has revealed, so returning to one shows them again.
  `CREATE TABLE IF NOT EXISTS engage_reveals (
    question_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, created_at TEXT NOT NULL)`,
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
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export async function sha256Hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function randomBytes(n) { const b = new Uint8Array(n); crypto.getRandomValues(b); return b; }
export function newSessionCode() { return [...randomBytes(6)].map(b => CODE_ALPHA[b % CODE_ALPHA.length]).join(''); }
export function newPresenterKey() {
  return btoa(String.fromCharCode(...randomBytes(24))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Validate and normalise a question definition (builder, duplicate and the CLI script).
export function normQuestion(x) {
  const type = String(x?.type || '');
  if (!TYPES.has(type)) return { error: 'Choose a question type.' };
  const prompt = clean(x.prompt, MAX_PROMPT);
  if (!prompt) return { error: 'Write the question.' };
  const opts = Array.isArray(x.options) ? x.options.map(o => clean(o, MAX_OPTION)).filter(Boolean) : [];
  if (type === 'choice' || type === 'ranking') {
    if (opts.length < 2) return { error: `A ${type === 'choice' ? 'poll' : 'ranking'} needs at least two options.` };
    if (opts.length > MAX_OPTIONS) return { error: `Use at most ${MAX_OPTIONS} options.` };
    const max = Math.max(1, Math.min(parseInt(x.maxChoices, 10) || (type === 'ranking' ? opts.length : 1), opts.length));
    return { q: { type, prompt, options: opts, max } };
  }
  if (type === 'rating') {
    const scale = Math.max(2, Math.min(parseInt(x.maxChoices, 10) || 5, 10));
    const labels = [clean(x.options?.[0], 40) || 'Not important', clean(x.options?.[1], 40) || 'Very important'];
    return { q: { type, prompt, options: labels, max: scale } };
  }
  return { q: { type, prompt, options: null, max: 1 } };
}

function parseOptions(q) {
  try { return q.options ? JSON.parse(q.options) : []; } catch { return []; }
}
function publicQuestion(q, index, total) {
  return q && { id: q.id, type: q.type, prompt: q.prompt, options: parseOptions(q), maxChoices: q.max_choices, number: index + 1, total };
}

// Word cloud text: trim, collapse spacing, drop surrounding punctuation and quotes.
function cloudText(w) {
  return String(w ?? '').replace(/\s+/g, ' ').trim().replace(/^[\s"'“”‘’.,;:!?()\[\]{}\-–—]+|[\s"'“”‘’.,;:!?()\[\]{}\-–—]+$/g, '');
}
// One consistent spelling per word: the most used form that is not shouting in
// capitals (acronyms such as RPAS stay), with the first letter capitalised.
function displayForm(forms) {
  const list = [...forms.entries()].sort((a, b) => b[1] - a[1]);
  const shouting = t => t.length > 5 && /[A-Z]/.test(t) && t === t.toUpperCase();
  let best = (list.find(([t]) => !shouting(t)) || list[0])[0];
  if (shouting(best)) best = best.toLowerCase();
  return best.charAt(0).toUpperCase() + best.slice(1);
}

// Aggregate one question's responses into what the screens show.
async function results(db, q, { includeHidden = false } = {}) {
  const rows = (await db.prepare(
    `SELECT id, value, hidden, created_at FROM engage_responses WHERE question_id = ? ORDER BY created_at DESC LIMIT 2000`
  ).bind(q.id).all()).results ?? [];
  const count = rows.length;
  const parsed = r => { try { return JSON.parse(r.value); } catch { return null; } };
  if (q.type === 'choice') {
    const tally = parseOptions(q).map(() => 0);
    for (const r of rows) for (const i of [].concat(parsed(r) ?? [])) if (tally[i] !== undefined) tally[i]++;
    return { count, tally };
  }
  if (q.type === 'rating') {
    const dist = new Array(q.max_choices).fill(0); let sum = 0, n = 0;
    for (const r of rows) { const v = parsed(r); if (Number.isInteger(v) && v >= 1 && v <= q.max_choices) { dist[v - 1]++; sum += v; n++; } }
    return { count, dist, average: n ? Math.round(sum / n * 10) / 10 : null };
  }
  if (q.type === 'ranking') {
    const opts = parseOptions(q), k = q.max_choices;
    // Points: 1st place earns k, 2nd k-1, … (Borda count over the top k).
    const items = opts.map((_, i) => ({ i, points: 0, first: 0, rankSum: 0, ranked: 0 }));
    for (const r of rows) {
      const order = parsed(r); if (!Array.isArray(order)) continue;
      order.slice(0, k).forEach((i, pos) => { const it = items[i]; if (!it) return; it.points += k - pos; it.rankSum += pos + 1; it.ranked++; if (pos === 0) it.first++; });
    }
    const list = items.map(({ rankSum, ...it }) => ({ ...it, avgRank: it.ranked ? Math.round(rankSum / it.ranked * 10) / 10 : null }))
      .sort((a, b) => b.points - a.points || b.first - a.first || a.i - b.i);
    return { count, items: list, maxPoints: count * k };
  }
  if (q.type === 'wordcloud') {
    const m = new Map();
    for (const r of rows) {
      if (r.hidden) continue;
      const mine = new Set(); // one person's repeated word counts once
      for (const w of [].concat(parsed(r) ?? [])) {
        const text = cloudText(w), key = text.toLowerCase();
        if (!key || mine.has(key)) continue;
        mine.add(key);
        const e = m.get(key) || { key, n: 0, forms: new Map() };
        e.n++; e.forms.set(text, (e.forms.get(text) || 0) + 1); m.set(key, e);
      }
    }
    const words = [...m.values()].map(e => ({ word: displayForm(e.forms), key: e.key, n: e.n }))
      .sort((a, b) => b.n - a.n || a.key.localeCompare(b.key)).slice(0, 80);
    return { count, words };
  }
  const list = rows.filter(r => includeHidden || !r.hidden).slice(0, includeHidden ? 300 : 1000)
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
async function responseCounts(db, sessionId) {
  return new Map(((await db.prepare(
    `SELECT question_id, COUNT(*) AS n FROM engage_responses WHERE session_id = ? GROUP BY question_id`
  ).bind(sessionId).all()).results ?? []).map(r => [r.question_id, r.n]));
}

// Clean a participant's answer for this question type; returns stored JSON/text or an error.
function cleanValue(q, value) {
  const n = parseOptions(q).length;
  if (q.type === 'choice') {
    const picks = [...new Set([].concat(value).map(Number))].filter(i => Number.isInteger(i) && i >= 0 && i < n);
    if (!picks.length) return { error: 'Choose an option.' };
    if (picks.length > q.max_choices) return { error: `Choose up to ${q.max_choices}.` };
    return { v: JSON.stringify(picks) };
  }
  if (q.type === 'rating') {
    const v = Number(value);
    if (!Number.isInteger(v) || v < 1 || v > q.max_choices) return { error: `Choose a number from 1 to ${q.max_choices}.` };
    return { v: JSON.stringify(v) };
  }
  if (q.type === 'ranking') {
    const order = [...new Set([].concat(value).map(Number))].filter(i => Number.isInteger(i) && i >= 0 && i < n);
    if (order.length !== Math.min(q.max_choices, n)) return { error: `Rank ${q.max_choices === n ? 'every option' : `your top ${q.max_choices}`}.` };
    return { v: JSON.stringify(order) };
  }
  if (q.type === 'wordcloud') {
    const words = [].concat(value).map(w => clean(w, MAX_WORD)).filter(Boolean).slice(0, MAX_WORDS);
    if (!words.length) return { error: 'Enter at least one word.' };
    return { v: JSON.stringify(words) };
  }
  const text = clean(value, MAX_OPEN);
  if (!text) return { error: 'Write a response first.' };
  return { v: text };
}

function csvCell(v) {
  const s = String(v ?? '');
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function readable(q, raw) {
  try {
    const v = JSON.parse(raw), opts = parseOptions(q);
    if (q.type === 'choice') return v.map(i => opts[i]).join('; ');
    if (q.type === 'ranking') return v.map((i, p) => `${p + 1}. ${opts[i]}`).join('; ');
    if (q.type === 'rating') return `${v} of ${q.max_choices}`;
    if (q.type === 'wordcloud') return v.join('; ');
  } catch { /* plain text */ }
  return raw;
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
    lines.push([e.n, e.q.type, e.q.prompt, anon.get(r.participant_id), readable(e.q, r.value), r.hidden ? 'yes' : 'no', r.created_at].map(csvCell).join(','));
  }
  const name = `engage-${session.code}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response('﻿' + lines.join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' },
  });
}

// Create a session with its questions. Returns { code, key } — the key is never stored.
export async function createSession(db, title, questions) {
  const t = clean(title, MAX_TITLE);
  if (!t) return { error: 'Give the session a title.' };
  if (!questions.length || questions.length > MAX_QUESTIONS) return { error: `A session needs 1 to ${MAX_QUESTIONS} questions.` };
  const norm = [];
  for (const [i, x] of questions.entries()) { const r = normQuestion(x); if (r.error) return { error: `Question ${i + 1}: ${r.error}` }; norm.push(r.q); }
  const key = newPresenterKey(), hash = await sha256Hex(key), id = crypto.randomUUID(), now = new Date().toISOString();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newSessionCode();
    if (await db.prepare(`SELECT 1 FROM engage_sessions WHERE code = ?`).bind(code).first()) continue;
    await db.batch([
      db.prepare(`INSERT INTO engage_sessions (id, code, title, presenter_key_hash, active_question_id, show_results, status, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, 0, 'open', ?, ?)`)
        .bind(id, code, t, hash, now, now),
      ...norm.map((q, i) => db.prepare(`INSERT INTO engage_questions (id, session_id, position, type, prompt, options, max_choices, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), id, i, q.type, q.prompt, q.options ? JSON.stringify(q.options) : null, q.max, now)),
    ]);
    return { code, key };
  }
  return { error: 'Could not create a session code. Try again.' };
}

// Session builder: edit title and questions. Questions that already have answers
// keep their type and options (changing them would garble the results).
async function edit(db, session, qs, b, now) {
  const counts = await responseCounts(db, session.id);
  const find = id => qs.find(q => q.id === id);
  const touch = () => db.prepare(`UPDATE engage_sessions SET updated_at = ? WHERE id = ?`).bind(now, session.id).run();
  switch (b.op) {
    case 'title': {
      const t = clean(b.title, MAX_TITLE); if (!t) return fail('Give the session a title.');
      await db.prepare(`UPDATE engage_sessions SET title = ?, updated_at = ? WHERE id = ?`).bind(t, now, session.id).run(); break;
    }
    case 'add': {
      if (qs.length >= MAX_QUESTIONS) return fail(`A session can have up to ${MAX_QUESTIONS} questions.`);
      const r = normQuestion(b.question); if (r.error) return fail(r.error);
      const pos = (qs.at(-1)?.position ?? -1) + 1;
      await db.prepare(`INSERT INTO engage_questions (id, session_id, position, type, prompt, options, max_choices, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), session.id, pos, r.q.type, r.q.prompt, r.q.options ? JSON.stringify(r.q.options) : null, r.q.max, now).run();
      await touch(); break;
    }
    case 'update': {
      const q = find(b.questionId); if (!q) return fail('Question not found.', 404);
      const r = normQuestion(b.question); if (r.error) return fail(r.error);
      if (counts.get(q.id)) {
        const same = r.q.type === q.type && JSON.stringify(r.q.options) === (q.options ?? 'null') && r.q.max === q.max_choices;
        if (!same) return fail('This question already has answers, so only its wording can change. Clear its answers first to change the type or options.', 409);
      }
      await db.prepare(`UPDATE engage_questions SET type = ?, prompt = ?, options = ?, max_choices = ? WHERE id = ? AND session_id = ?`)
        .bind(r.q.type, r.q.prompt, r.q.options ? JSON.stringify(r.q.options) : null, r.q.max, q.id, session.id).run();
      await touch(); break;
    }
    case 'delete': {
      const q = find(b.questionId); if (!q) return fail('Question not found.', 404);
      if (qs.length <= 1) return fail('A session needs at least one question.');
      if (counts.get(q.id) && !b.confirm) return fail(`This question has ${counts.get(q.id)} answers. Confirm to delete them with it.`, 409);
      await db.batch([
        db.prepare(`DELETE FROM engage_responses WHERE question_id = ? AND session_id = ?`).bind(q.id, session.id),
        db.prepare(`DELETE FROM engage_questions WHERE id = ? AND session_id = ?`).bind(q.id, session.id),
        db.prepare(`DELETE FROM engage_reveals WHERE question_id = ? AND session_id = ?`).bind(q.id, session.id),
        db.prepare(`UPDATE engage_sessions SET active_question_id = CASE WHEN active_question_id = ? THEN NULL ELSE active_question_id END, updated_at = ? WHERE id = ?`).bind(q.id, now, session.id),
      ]);
      break;
    }
    case 'move': {
      const i = qs.findIndex(q => q.id === b.questionId), j = i + (b.dir < 0 ? -1 : 1);
      if (i < 0) return fail('Question not found.', 404);
      if (j < 0 || j >= qs.length) break;
      const order = qs.map(q => q.id); [order[i], order[j]] = [order[j], order[i]];
      await db.batch(order.map((id, pos) => db.prepare(`UPDATE engage_questions SET position = ? WHERE id = ? AND session_id = ?`).bind(pos, id, session.id)));
      await touch(); break;
    }
    default: return fail('Unknown change.');
  }
  return out({ ok: true });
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
    if (res?.responses) res.responses = res.responses.slice(0, 300);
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
      const counts = await responseCounts(db, session.id);
      const people = (await db.prepare(`SELECT COUNT(DISTINCT participant_id) AS n FROM engage_responses WHERE session_id = ?`).bind(session.id).first())?.n ?? 0;
      const active = qs.find(q => q.id === session.active_question_id) || null;
      return out({
        title: session.title, code: session.code, status: session.status,
        activeQuestionId: session.active_question_id, showResults: !!session.show_results, participants: people,
        questions: qs.map((q, i) => ({ ...publicQuestion(q, i, qs.length), responses: counts.get(q.id) || 0 })),
        results: active ? await results(db, active, { includeHidden: true }) : null,
      });
    }
    if (action === 'report' && request.method === 'GET') {
      const people = (await db.prepare(`SELECT COUNT(DISTINCT participant_id) AS n FROM engage_responses WHERE session_id = ?`).bind(session.id).first())?.n ?? 0;
      const questions = [];
      for (const [i, q] of qs.entries()) questions.push({ ...publicQuestion(q, i, qs.length), results: await results(db, q) });
      return out({ title: session.title, code: session.code, status: session.status, participants: people, createdAt: session.created_at, generatedAt: now, questions });
    }
    if (action === 'export.csv' && request.method === 'GET') return exportCsv(db, session, qs);
    if (action === 'edit' && request.method === 'POST') {
      let b; try { b = await request.json(); } catch { return fail('Invalid request.'); }
      return edit(db, session, qs, b, now);
    }
    if (action === 'duplicate' && request.method === 'POST') {
      let b = {}; try { b = await request.json(); } catch { /* optional body */ }
      const r = await createSession(db, b.title || `${session.title} (copy)`,
        qs.map(q => ({ type: q.type, prompt: q.prompt, options: parseOptions(q), maxChoices: q.max_choices })));
      return r.error ? fail(r.error) : out(r);
    }
    if (action === 'control' && request.method === 'POST') {
      let b; try { b = await request.json(); } catch { return fail('Invalid request.'); }
      const set = (sql, ...v) => db.prepare(`UPDATE engage_sessions SET ${sql}, updated_at = ? WHERE id = ?`).bind(...v, now, session.id).run();
      switch (b.action) {
        case 'activate': {
          if (b.questionId !== null && !qs.some(q => q.id === b.questionId)) return fail('Question not found.', 404);
          // A question opens with results hidden, unless the presenter revealed them before.
          const seen = b.questionId && await db.prepare(`SELECT 1 FROM engage_reveals WHERE question_id = ? AND session_id = ?`).bind(b.questionId, session.id).first();
          await set('active_question_id = ?, show_results = ?', b.questionId, seen ? 1 : 0); break;
        }
        case 'show':
          await set('show_results = 1');
          if (session.active_question_id) await db.prepare(`INSERT INTO engage_reveals (question_id, session_id, created_at) VALUES (?, ?, ?) ON CONFLICT (question_id) DO NOTHING`)
            .bind(session.active_question_id, session.id, now).run();
          break;
        case 'hide':
          await set('show_results = 0');
          if (session.active_question_id) await db.prepare(`DELETE FROM engage_reveals WHERE question_id = ? AND session_id = ?`).bind(session.active_question_id, session.id).run();
          break;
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
