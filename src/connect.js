// Adds or removes the dog's hooks in Claude Code's user settings. Leaves everything else in the file alone.
const fs = require('fs'), os = require('os'), path = require('path');
const HOOK = path.join(__dirname, '..', 'bin', 'hook.js'), MARK = '--sidesquirrel';
const EVENTS = { UserPromptSubmit: {}, PreToolUse: {}, PostToolUseFailure: { async: true }, Notification: { async: true }, Stop: { async: true }, SessionEnd: {} };
const file = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');
const ours = h => Array.isArray(h.args) && h.args.includes(MARK);

// `node` must be real Node, not Electron. realpath, because version managers hand out temporary links.
function hooksFor(node = process.execPath) {
  try { node = fs.realpathSync(node); } catch {}
  return Object.fromEntries(Object.entries(EVENTS).map(([e, extra]) => [e, [{ hooks: [{ type: 'command', command: node, args: [HOOK, MARK], timeout: 5, ...extra }] }]]));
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
function change(on, node) {
  const f = file(); let settings = {}, had = fs.existsSync(f);
  if (had) {
    try { settings = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '') || '{}'); } catch (e) { throw new Error(`${f} is not valid JSON, so I left it alone (${e.message})`); }
    fs.copyFileSync(f, f + '.before-sidesquirrel');
  } else if (!on) return f;
  strip(settings);
  if (on) { settings.hooks ||= {}; for (const [e, g] of Object.entries(hooksFor(node))) settings.hooks[e] = [...(settings.hooks[e] || []), ...g]; }
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(settings, null, 2) + '\n');
  return f;
}
const connected = () => { try { return Object.values(JSON.parse(fs.readFileSync(file(), 'utf8')).hooks || {}).some(gs => gs.some(g => (g.hooks || []).some(ours))); } catch { return false; } };
module.exports = { connect: node => change(true, node), disconnect: () => change(false), connected, hooksFor };
