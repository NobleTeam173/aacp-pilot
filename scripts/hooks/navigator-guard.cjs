#!/usr/bin/env node
// Claude Code PreToolUse hook: enforces the AACP Main / Career Navigator system boundary.
//
// AACP Main owns: youth, employer, postsecondary, coach, admin, super_admin
// Career Navigator owns: participant, navigator (and all navigator_* tables)
//
// Exit code 2 blocks the tool call and shows the message to Claude.
// See CLAUDE.md, "Career Navigator guardrail" and "System boundary" sections.
let raw = '';
process.stdin.on('data', d => (raw += d)).on('end', () => {
  let cmd = '';
  try {
    const input = JSON.parse(raw).tool_input || {};
    cmd = String(input.command || input.query || '');
  } catch {
    process.exit(0);
  }
  const c = cmd.replace(/\s+/g, ' ');

  const rules = [
    // ── Career Navigator table / trigger guard ──────────────────────────────
    [/\bdrop\s+(trigger|table)\s+(if\s+exists\s+)?["`]?nav(igator)?_/i,
      'drops a Career Navigator guard trigger or table'],
    [/navigator_guard_override/i,
      'touches navigator_guard_override (only the owner adds overrides, by hand)'],
    [/\bdelete\s+from\s+["`]?navigator_/i,
      'deletes Career Navigator data'],
    [/\b(update|alter)\s+(table\s+)?["`]?navigator_accounts/i,
      'changes the Career Navigator registry'],
    [/d1\s+time-travel\s+restore/i,
      'rolls back the shared D1 database (affects Career Navigator)'],

    // ── Cross-system role mixing guard ──────────────────────────────────────
    // Catch queries that select/update/delete participant or navigator roles
    // from contexts that should only touch AACP Main roles.
    [/\bWHERE\b.{0,120}\brole\s*=\s*'participant'/i,
      "filters by role='participant' (Career Navigator role) in what appears to be an AACP Main query — use NAVIGATOR_ROLES_SQL constant or add an explicit LEFT JOIN navigator_accounts exclusion"],
    [/\bSET\s+role\s*=\s*'participant'/i,
      "sets role='participant' on a users row — participant is a Career Navigator role; AACP Main accounts must use youth/employer/postsecondary/coach"],
    [/\bINSERT\b.{0,200}\brole\s*[,)].{0,100}'participant'/i,
      "inserts a user with role='participant' — that is a Career Navigator role; check which system this registration belongs to"],
  ];

  for (const [re, why] of rules) {
    if (re.test(c)) {
      process.stderr.write(
        `Blocked by the AACP/Career Navigator boundary guardrail: this command ${why}.\n` +
        'AACP Main (youth/employer/postsecondary/coach) and Career Navigator (participant/navigator) ' +
        'share the D1 database but must never mix in queries or admin views.\n' +
        'Stop and ask the user; they can run it themselves if it is intentional.\n'
      );
      process.exit(2);
    }
  }
  process.exit(0);
});
