// Adds or removes the dog's hooks in Claude Code's and Codex's user settings. Leaves everything else in those files alone.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const HOOK = path.join(__dirname, '..', 'bin', 'hook.js'), MARK = '--sidesquirrel', later = { async: true };
const home = { claude: () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), codex: () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex') };
const AGENTS = {
  claude: {
    name: 'Claude Code', file: () => path.join(home.claude(), 'settings.json'),
    events: { UserPromptSubmit: {}, PreToolUse: {}, PostToolUseFailure: later, Notification: later, Stop: later, SessionEnd: {} },
    run: node => ({ command: node, args: [HOOK, MARK] }),
  },
  codex: {
    name: 'Codex', file: () => path.join(home.codex(), 'hooks.json'),
    events: { UserPromptSubmit: {}, PreToolUse: {}, PermissionRequest: later, Stop: later, Interrupt: { timeout: 3 }, SessionEnd: { timeout: 3 } },
    run: node => ({ command: process.platform === 'win32' ? `${bare(node)} "${HOOK}" ${MARK} --codex` : [node, HOOK].map(s => `'${s.replace(/'/g, `'\\''`)}'`).join(' ') + ` ${MARK} --codex` }),
  },
};
const ours = h => (Array.isArray(h.args) && h.args.includes(MARK)) || (typeof h.command === 'string' && h.command.includes(MARK));

// Codex takes one command line, and on Windows runs it in PowerShell or cmd. Only a program without quotes works in both,
// so C:\Program Files\nodejs\node.exe has to go by its short name.
function bare(node) {
  const ok = s => /^[\w:\\.~-]+$/.test(s); if (ok(node)) return node;
  try { const s = execFileSync('cmd.exe', ['/d', '/s', '/c', `"for %I in ("${node}") do @echo %~sI"`], { encoding: 'utf8', windowsVerbatimArguments: true, windowsHide: true }).trim(); if (ok(s) && fs.existsSync(s)) return s; } catch {}
  return 'node';
}
// `node` must be real Node, not Electron. realpath, because version managers hand out temporary links.
function hooksFor(agent, node = process.execPath) {
  try { node = fs.realpathSync(node); } catch {}
  const run = AGENTS[agent].run(node);
  return Object.fromEntries(Object.entries(AGENTS[agent].events).map(([e, extra]) => [e, [{ hooks: [{ type: 'command', ...run, timeout: 5, ...extra }] }]]));
}
function strip(settings) {
  for (const [event, groups] of Object.entries(settings.hooks || {})) {
    if (!Array.isArray(groups)) continue;
    const kept = groups.map(g => Array.isArray(g.hooks) && g.hooks.some(ours) ? { ...g, hooks: g.hooks.filter(h => !ours(h)) } : g).filter(g => !Array.isArray(g.hooks) || g.hooks.length);
    if (kept.length) settings.hooks[event] = kept; else delete settings.hooks[event];
  }
  if (settings.hooks && !Object.keys(settings.hooks).length) delete settings.hooks;
  return settings;
}
function change(agent, on, node) {
  const f = AGENTS[agent].file(); let settings = {}, had = fs.existsSync(f);
  if (had) {
    try { settings = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '') || '{}'); } catch (e) { throw new Error(`${f} is not valid JSON, so I left it alone (${e.message})`); }
    fs.copyFileSync(f, f + '.before-sidesquirrel');
  } else if (!on) return f;
  strip(settings);
  if (on) { settings.hooks ||= {}; for (const [e, g] of Object.entries(hooksFor(agent, node))) settings.hooks[e] = [...(settings.hooks[e] || []), ...g]; }
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(settings, null, 2) + '\n');
  return f;
}
const connected = agent => {
  if (!agent) return Object.keys(AGENTS).some(connected);
  try { return Object.values(JSON.parse(fs.readFileSync(AGENTS[agent].file(), 'utf8')).hooks || {}).some(gs => gs.some(g => (g.hooks || []).some(ours))); } catch { return false; }
};
// The agents this computer seems to have.
const found = () => { const a = Object.keys(AGENTS).filter(k => fs.existsSync(home[k]())); return a.length ? a : ['claude']; };
module.exports = { AGENTS, found, connect: (agent, node) => change(agent, true, node), disconnect: agent => change(agent, false), connected, hooksFor };
