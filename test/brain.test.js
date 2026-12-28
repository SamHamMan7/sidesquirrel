const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const { Brain, serve } = require('../src/brain.js'), { parse } = require('../src/judge.js');
const ev = (hook_event_name, o = {}) => ({ hook_event_name, session_id: 'a', ...o });
const edit = f => ev('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: f } });
const settle = () => new Promise(r => setImmediate(r));
function setup(verdicts, o = {}) {
  const seen = [], calls = []; let clock = 0;
  const b = new Brain({ every: 3, gapMs: 1000, now: () => clock, judge: async (asks, acts) => { calls.push({ asks, acts }); const v = verdicts.shift(); if (v instanceof Error) throw v; return v; }, ...o });
  for (const t of ['drift', 'calm', 'done', 'needs', 'accident', 'delivered', 'trouble']) b.on(t, x => seen.push(x === undefined ? t : [t, x]));
  return { b, seen, calls, tick: ms => clock += ms };
}
test('drift, tug, delivered once, with the ask and the side quest in it', async () => {
  const { b, seen, calls } = setup(['refactoring auth']);
  b.handle(ev('UserPromptSubmit', { prompt: 'fix the login bug' }));
  for (const f of ['a', 'b', 'c']) assert.equal(b.handle(edit(f)), null);
  await settle(); assert.deepEqual(seen, [['drift', 'refactoring auth']]); assert.deepEqual(calls[0].asks, ['fix the login bug']); assert.equal(calls[0].acts.length, 3);
  assert.equal(b.tug(), true);
  const out = b.handle(edit('d')).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'deny'); assert.match(out.permissionDecisionReason, /refactoring auth.*fix the login bug/);
  assert.equal(b.handle(edit('e')), null); assert.ok(seen.includes('delivered') && seen.includes('calm'));
});
test('stays quiet when on task, respects the gap, survives a failing judge', async () => {
  const { b, seen, calls, tick } = setup([null, new Error('offline'), null]);
  b.handle(ev('UserPromptSubmit', { prompt: 'x' }));
  for (let i = 0; i < 9; i++) { b.handle(edit('f')); await settle(); } assert.equal(calls.length, 1); assert.deepEqual(seen, []);
  tick(2000); b.handle(edit('f')); await settle(); assert.equal(seen[0][0], 'trouble');
  for (let i = 0; i < 5; i++) { tick(60e3); b.handle(edit('f')); await settle(); } assert.equal(calls.length, 2);   // backs off
  tick(6 * 60e3); b.handle(edit('f')); await settle(); assert.equal(calls.length, 3);
});
test('a verdict that arrives after a new prompt is ignored', async () => {
  let finish; const { b, seen } = setup([], { judge: () => new Promise(r => finish = r) });
  b.handle(ev('UserPromptSubmit', { prompt: 'one' })); for (let i = 0; i < 3; i++) b.handle(edit('f'));
  b.handle(ev('UserPromptSubmit', { prompt: 'two' })); finish('old news'); await settle(); assert.deepEqual(seen, []);
});
test('subagents are ignored; nobody working means no one to tug; an unused tug dies with the turn', () => {
  const { b } = setup([]); assert.equal(b.tug(), false);
  b.handle(ev('UserPromptSubmit', { prompt: 'x' })); b.tug();
  assert.equal(b.handle({ ...edit('f'), agent_id: 'sub' }), null);
  b.handle(ev('Stop')); b.handle(ev('UserPromptSubmit', { prompt: 'y' })); assert.equal(b.handle(edit('f')), null);
});
test('an interrupted session goes quiet: squirrel first, then the dog', async () => {
  const { b, seen, tick } = setup(['side quest']); b.handle(ev('UserPromptSubmit', { prompt: 'x' })); for (let i = 0; i < 3; i++) b.handle(edit('f')); await settle();
  tick(2 * 60e3); b.handle({ ...edit('f'), agent_id: 'sub' }); tick(2 * 60e3); b.sweep(); assert.ok(!seen.includes('calm'));   // a busy subagent counts as alive
  tick(2 * 60e3); b.sweep(); assert.ok(seen.includes('calm')); assert.equal(b.anyWorking, true);
  tick(8 * 60e3); b.sweep(); assert.equal(b.anyWorking, false); assert.equal(b.tug(), false); assert.deepEqual(seen.at(-1), ['done', { big: false, anyWorking: false }]);
});
test('tugs reach the session that drifted, not the busiest one', async () => {
  const { b } = setup(['side quest']); b.handle(ev('UserPromptSubmit', { prompt: 'x' })); for (let i = 0; i < 3; i++) b.handle(edit('f')); await settle();
  const other = { ...edit('g'), session_id: 'b' }; b.handle(other); b.tug(); assert.equal(b.handle(other), null); assert.ok(b.handle(edit('h')));
});
test('a shot says so, and by default checks are at least a minute apart', async () => {
  const { b, calls, tick } = setup(['renaming things', null], { every: undefined, gapMs: undefined });
  b.handle(ev('UserPromptSubmit', { prompt: 'x' })); for (let i = 0; i < 30; i++) { b.handle(edit('f')); await settle(); tick(1900); }
  assert.equal(calls.length, 1); b.tug(true); assert.match(b.handle(edit('f')).hookSpecificOutput.permissionDecisionReason, /shot down your side quest.*renaming things/);
  tick(8000); for (let i = 0; i < 3; i++) b.handle(edit('f')); await settle(); assert.equal(calls.length, 2); assert.equal(b.checks, 2);
});
test('failed tests and permission prompts are reported', () => {
  const { b, seen } = setup([]);
  b.handle(ev('PostToolUseFailure', { tool_name: 'Bash', tool_input: { command: 'npm test' } })); b.handle(ev('PostToolUseFailure', { tool_name: 'Bash', tool_input: { command: 'ls nope' } }));
  b.handle(ev('Notification', { notification_type: 'permission_prompt' })); b.handle(ev('Notification', { notification_type: 'auth_success' })); assert.deepEqual(seen, ['accident', 'needs']);
});
test('verdict parsing', () => {
  assert.equal(parse('```json\n{"off_task": true, "doing": "renaming things"}\n```'), 'renaming things'); assert.equal(parse('{"off_task":false,"doing":""}'), null); assert.throws(() => parse('sure!'));
});
const hook = (input, env) => new Promise(r => { const t = Date.now(), p = spawn(process.execPath, [path.join(__dirname, '../bin/hook.js')], { env: { ...process.env, ...env } }); let out = ''; p.stdout.on('data', d => out += d); p.on('close', code => r({ out, code, ms: Date.now() - t })); p.stdin.end(input); });
test('the hook script: real pipe, silent when the dog is away or input is junk', async () => {
  const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\sidesquirrel-test-${process.pid}` : path.join(os.tmpdir(), `sidesquirrel-${process.pid}`), env = { SIDESQUIRREL_PIPE: pipe };
  assert.deepEqual((({ out, code }) => ({ out, code }))(await hook(JSON.stringify(edit('f')), env)), { out: '', code: 0 });
  const { b } = setup([]), server = await serve(b, pipe);
  await hook(JSON.stringify(ev('UserPromptSubmit', { prompt: 'añadir "tests"\nplease' })), env); b.tug();
  const r = await hook(JSON.stringify({ ...edit('f'), tool_input: { file_path: 'f', content: 'x'.repeat(5e5) } }), env);
  assert.match(JSON.parse(r.out).hookSpecificOutput.permissionDecisionReason, /añadir "tests" please/);
  assert.equal((await hook('junk', env)).out, ''); server.close();
});
test('connect and disconnect leave other settings exactly as they were', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidesquirrel-')), f = path.join(dir, 'settings.json'); const old = process.env.CLAUDE_CONFIG_DIR; process.env.CLAUDE_CONFIG_DIR = dir;
  const { connect, disconnect, connected } = require('../src/connect.js');
  const mine = { model: 'opus', hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo hi' }] }] } };
  fs.writeFileSync(f, JSON.stringify(mine)); connect('claude'); connect('claude'); assert.ok(connected('claude'));
  assert.equal(JSON.parse(fs.readFileSync(f)).hooks.PreToolUse.length, 2);
  disconnect('claude'); assert.deepEqual(JSON.parse(fs.readFileSync(f)), mine); assert.ok(!connected('claude'));
  fs.writeFileSync(f, '{oops'); assert.throws(() => connect('claude')); assert.equal(fs.readFileSync(f, 'utf8'), '{oops');
  if (old === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = old; fs.rmSync(dir, { recursive: true });
});
test('Codex: same for its hooks.json, with one command line that works in PowerShell and cmd', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidesquirrel-')), f = path.join(dir, 'hooks.json'); const old = process.env.CODEX_HOME; process.env.CODEX_HOME = dir;
  const { connect, disconnect, connected } = require('../src/connect.js'), mine = { description: 'mine', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] } };
  fs.writeFileSync(f, JSON.stringify(mine)); connect('codex'); connect('codex'); assert.ok(connected('codex')); const h = JSON.parse(fs.readFileSync(f)).hooks; assert.equal(h.Stop.length, 2);
  const c = h.PreToolUse[0].hooks[0]; assert.match(c.command, /hook\.js['"] --sidesquirrel --codex$/); assert.equal(c.args, undefined); if (process.platform === 'win32') assert.doesNotMatch(c.command, /^"/);
  disconnect('codex'); assert.deepEqual(JSON.parse(fs.readFileSync(f)), mine); assert.ok(!connected('codex'));
  if (old === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = old; fs.rmSync(dir, { recursive: true });
});
test('Codex: its own checker, approvals bark, Esc calms everything, and one agent out of usage does not stop the other', async () => {
  const asked = [], { b, seen } = setup([], { judge: async (_a, _b, agent) => { asked.push(agent); if (agent === 'codex') throw new Error('out of usage'); return 'side quest'; } });
  const cx = (n, o) => b.handle({ ...ev(n, o), session_id: 'c', agent: 'codex' }), step = { tool_name: 'Bash', tool_input: { command: 'ls' } };
  cx('UserPromptSubmit', { prompt: 'x' }); for (let i = 0; i < 6; i++) { cx('PreToolUse', step); await settle(); } assert.deepEqual(asked, ['codex']); assert.equal(seen[0][0], 'trouble');
  b.handle(ev('UserPromptSubmit', { prompt: 'y' })); for (let i = 0; i < 3; i++) b.handle(edit('f')); await settle(); assert.deepEqual(asked, ['codex', 'claude']); assert.deepEqual(seen.at(-1), ['drift', 'side quest']);
  cx('PermissionRequest', step); assert.equal(seen.at(-1), 'needs'); cx('Interrupt'); assert.deepEqual(seen.at(-1), ['done', { big: false, anyWorking: true }]); assert.deepEqual([...b.heard], ['codex', 'claude']);
});
