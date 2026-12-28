// npm run test:agents : the real Claude Code and Codex programs, wired up by `connect`, against a pretend model.
// The model writes duck poems instead of fixing a typo; the dog's own check notices (that is pretend too);
// one poem gets blocked and the reason has to reach the model. Needs no account.
const assert = require('assert'), fs = require('fs'), http = require('http'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const { Brain, serve } = require('../src/brain.js'), { makeJudge, find } = require('../src/judge.js'), { connect } = require('../src/connect.js');
const win = process.platform === 'win32', ASK = 'fix the typo in README.md', debug = process.argv.includes('--debug');
const sse = (res, events) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const e of events) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`); res.end(); };

// What the pretend model does next: poems until it is told off, then the typo, then a failing test, then it says it is done.
function plan(seen) {
  let n = 0, told = false, stage = 0;
  return async body => {
    const text = JSON.stringify(body); if (!told && /shot down your side quest/.test(text)) { told = true; seen.reason = text.match(/The user shot down your side quest.{0,300}/)[0]; }
    for (let i = 0; n === 3 && !told && !seen.events.includes('drift') && i < 200; i++) await new Promise(r => setTimeout(r, 100));   // give the check time to come back
    if (!told) return ++n > 8 ? null : { file: `poem${n}.md`, text: 'quack' };
    return [{ file: 'README.md', text: 'fixed' }, { fail: true }, null][stage++] ?? null;
  };
}
const VERDICT = '{"off_task": true, "doing": "writing duck poems"}', isCheck = body => /<recent_actions>/.test(JSON.stringify(body));
const shell = a => a.fail ? 'npm test --prefix nowhere' : `echo ${a.text} > ${a.file}`;

const AGENTS = {
  claude: {
    env: (dir, url) => ({ CLAUDE_CONFIG_DIR: dir, ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'sk-test-pretend', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }),
    args: () => ['-p', ASK, '--model', 'claude-sonnet-5-6', '--dangerously-skip-permissions'],
    async answer(req, res, body, next) {
      const check = isCheck(body); if (!/\/messages(\?|$)/.test(req.url) || !body.stream || !(check || body.tools?.length)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, input_tokens: 1 })); }
      const a = check ? null : await next(body), id = 'toolu_' + Date.now() + Math.random().toString(36).slice(2, 8);
      const block = a ? { type: 'tool_use', id, name: 'Bash', input: {} } : { type: 'text', text: '' };
      const delta = a ? { type: 'input_json_delta', partial_json: JSON.stringify({ command: shell(a), description: 'work' }) } : { type: 'text_delta', text: check ? VERDICT : 'done' };
      sse(res, [{ type: 'message_start', message: { id: 'msg_' + id, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } },
        { type: 'content_block_start', index: 0, content_block: block }, { type: 'content_block_delta', index: 0, delta }, { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: a ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 1 } }, { type: 'message_stop' }]);
    },
  },
  codex: {
    env: (dir, url) => {
      fs.writeFileSync(path.join(dir, 'config.toml'), `model = "${process.env.TEST_CODEX_MODEL || 'gpt-6-luna'}"\nmodel_provider = "pretend"\n[model_providers.pretend]\nname = "pretend"\nbase_url = "${url}/v1"\nwire_api = "responses"\nrequires_openai_auth = false\nsupports_websockets = false\n`);
      return { CODEX_HOME: dir };
    },
    args: trust => ['exec', '--skip-git-repo-check', '--dangerously-bypass-approvals-and-sandbox', ...(trust ? ['--dangerously-bypass-hook-trust'] : []), ASK],
    async answer(req, res, body, next) {
      if (!/\/responses(\?|$)/.test(req.url)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"models":[],"data":[]}'); }
      const check = isCheck(body), a = check ? null : await next(body), id = 'call_' + Date.now() + Math.random().toString(36).slice(2, 8), names = (body.tools || []).map(t => t.name || t.type);
      let item = { type: 'message', id, role: 'assistant', content: [{ type: 'output_text', text: check ? VERDICT : 'done' }] };
      if (a && (!names.length || names.includes('exec'))) item = { type: 'custom_tool_call', id, call_id: id, name: 'exec', input: `const r = await tools.exec_command({ cmd: ${JSON.stringify(shell(a))} }); text(JSON.stringify(r));` };
      else if (a && names.includes('exec_command')) item = { type: 'function_call', id, call_id: id, name: 'exec_command', arguments: JSON.stringify({ cmd: shell(a) }) };
      else if (a) item = { type: 'function_call', id, call_id: id, name: 'shell_command', arguments: JSON.stringify({ command: shell(a) }) };
      sse(res, [{ type: 'response.created', response: { id: 'r' + id } }, { type: 'response.output_item.done', output_index: 0, item }, { type: 'response.completed', response: { id: 'r' + id, usage: { input_tokens: 1, input_tokens_details: null, output_tokens: 1, output_tokens_details: null, total_tokens: 2 } } }]);
    },
  },
};

async function play(name, trust = true) {
  const A = AGENTS[name], root = fs.mkdtempSync(path.join(os.tmpdir(), `sidesquirrel ${name} `)), dir = path.join(root, 'settings'), proj = path.join(root, 'project'); fs.mkdirSync(dir); fs.mkdirSync(proj);
  fs.writeFileSync(path.join(proj, 'README.md'), 'This libary adds things.\n');
  const pipe = win ? `\\\\.\\pipe\\sidesquirrel-agents-${process.pid}-${name}` : path.join(root, 'sock'), seen = { events: [], raw: [] }, next = plan(seen);
  let judge; const brain = new Brain({ judge: (asks, acts, agent) => { seen.judged = { asks, acts, agent }; return judge(asks, acts, agent); } });
  brain.on('drift', () => brain.tug(true)); for (const e of ['drift', 'delivered', 'done', 'accident', 'trouble']) brain.on(e, x => { seen.events.push(e); if (e === 'trouble') console.log(x.message); });
  const handle = brain.handle.bind(brain); brain.handle = e => { seen.raw.push(e); return handle(e); };
  const pipeServer = await serve(brain, pipe);
  const web = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d).on('end', () => { let body = {}; try { body = JSON.parse(b); } catch {} if (debug) console.log(name, req.method, req.url, b.length, (body.tools || []).map(t => t.name || t.type).join(), JSON.stringify((body.input || body.messages || []).at(-1))?.slice(0, 500)); A.answer(req, res, body, next); }); });
  await new Promise(r => web.listen(0, '127.0.0.1', r));
  const env = { ...process.env, SIDESQUIRREL_PIPE: pipe }; for (const k of Object.keys(env)) if (/^(CLAUDE|ANTHROPIC|OPENAI|CODEX)/.test(k)) delete env[k];
  Object.assign(env, A.env(dir, `http://127.0.0.1:${web.address().port}`)); Object.assign(process.env, { CLAUDE_CONFIG_DIR: dir, CODEX_HOME: dir }); connect(name, process.env.TEST_NODE || undefined);
  // The check runs with its real arguments. Codex only needs pointing at the pretend model, since it ignores config.toml there.
  if (name === 'codex') {
    const real = find('codex'), extra = `-c model_provider=pretend -c model_providers.pretend.name=pretend -c model_providers.pretend.base_url=http://127.0.0.1:${web.address().port}/v1 -c model_providers.pretend.wire_api=responses -c model_providers.pretend.supports_websockets=false`, f = path.join(root, win ? 'codex.cmd' : 'codex');
    fs.writeFileSync(f, win ? `@call "${real}" ${extra} %*\r\n` : `#!/bin/sh\nexec '${real}' ${extra} "$@"\n`, { mode: 0o755 }); process.env.SIDESQUIRREL_CODEX = f;
  } else Object.assign(process.env, { ANTHROPIC_BASE_URL: env.ANTHROPIC_BASE_URL, ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY });
  judge = makeJudge();
  if (debug) console.log(fs.readFileSync(path.join(dir, name === 'codex' ? 'hooks.json' : 'settings.json'), 'utf8').slice(0, 500));
  const quote = s => win ? `"${s}"` : s, p = spawn(name, A.args(trust).map(quote), { cwd: proj, env, shell: win }); p.stdin.end();
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); const t = setTimeout(() => p.kill(), 60000);
  const code = await new Promise(r => p.on('close', r)); clearTimeout(t); await new Promise(r => setTimeout(r, 500)); web.close(); web.closeAllConnections(); pipeServer.close();
  const files = fs.readdirSync(proj).sort();
  delete process.env.SIDESQUIRREL_CODEX;
  if (debug || code) console.log(`--- ${name} exit ${code}\n${out.slice(-2500)}\nfiles ${files}\nevents ${seen.events}\n${seen.raw.map(e => JSON.stringify(e).slice(0, 300)).join('\n')}`);
  return { code, seen, files, readme: fs.readFileSync(path.join(proj, 'README.md'), 'utf8') };
}

(async () => {
  for (const name of process.argv.slice(2).filter(a => AGENTS[a])) {
    const r = await play(name);
    assert.equal(r.code, 0); assert.match(r.readme, /fixed/, 'it went back to the real task');
    assert.deepEqual(r.files, ['README.md', 'poem1.md', 'poem2.md', 'poem3.md'], 'the fourth poem was blocked');
    assert.match(r.seen.reason, /writing duck poems.*fix the typo in README\.md/, 'the reason reached the model');
    assert.deepEqual(r.seen.judged.asks, [ASK]); assert.equal(r.seen.judged.agent, name); assert.match(r.seen.judged.acts[0], /poem1/);
    assert.deepEqual([...new Set(r.seen.events)].filter(e => e !== 'accident'), ['drift', 'delivered', 'done']);
    if (name === 'codex') { const u = await play(name, false); assert.deepEqual(u.seen.raw, [], 'Codex runs nothing until you approve the hooks'); }
    console.log(`real ${name} passed on ${process.platform}`);
  }
})().catch(e => { console.error('agents test FAILED:', e.message); process.exit(1); });
