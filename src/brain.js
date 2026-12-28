// Follows what each Claude Code or Codex session was asked to do, notices when it wanders, and passes on your tugs.
const { EventEmitter } = require('events');
const net = require('net'), fs = require('fs');

const oneLine = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const TESTS = /\b(test|tests|jest|vitest|pytest|mocha|rspec|ctest)\b/i;

function describe(tool, i = {}) {
  const what = i.command || i.file_path || i.notebook_path || i.url || i.query || i.pattern || i.description || i.path || '';
  const how = i.new_string || i.content || (i.command && i.description) || '';
  return oneLine(tool, 40) + ': ' + oneLine(what, 160) + (how ? ` (${oneLine(how, 120)})` : '');
}

class Brain extends EventEmitter {
  // judge(asks, actions, agent) resolves to a short label for the side quest, or null when the agent is on task.
  constructor({ judge = null, every = 3, gapMs = 60000, now = Date.now } = {}) {
    super(); Object.assign(this, { judge, every, gapMs, now }); this.sessions = new Map(); this.watching = true; this.checks = 0; this.paused = {}; this.heard = new Set();
  }

  handle(e) {
    if (!e || typeof e.session_id !== 'string') return null;
    const agent = e.agent === 'codex' ? 'codex' : 'claude'; this.heard.add(agent);
    let s = this.sessions.get(e.session_id);
    if (e.agent_id) { if (s) s.seen = this.now(); return null; }  // subagents do what they are told; watch the main one
    if (!s) this.sessions.set(e.session_id, s = { agent, asks: [], acts: [], count: 0, unjudged: 0, judgedAt: -Infinity, epoch: 0, working: false, drift: null, tug: null });
    s.seen = this.now();
    switch (e.hook_event_name) {
      case 'UserPromptSubmit':
        s.asks = [...s.asks, oneLine(e.prompt, 1500)].slice(-3);
        this.reset(s); s.count = 0; s.tug = null; s.working = true; this.emit('working'); break;
      case 'PreToolUse': {
        s.working = true; s.count++; s.unjudged++; s.acts = [...s.acts, describe(e.tool_name, e.tool_input)].slice(-20);
        this.emit('working');
        if (s.tug) {
          const reason = s.tug; this.reset(s); s.tug = null; this.emit('delivered');
          return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } };
        }
        this.consider(s); break;
      }
      case 'PostToolUseFailure': if (e.tool_name === 'Bash' && TESTS.test(e.tool_input?.command || '')) this.emit('accident'); break;
      case 'Notification': if (['permission_prompt', 'elicitation_dialog', 'agent_needs_input'].includes(e.notification_type)) this.emit('needs'); break;
      case 'PermissionRequest': this.emit('needs'); break;       // Codex
      case 'Interrupt': this.reset(s); s.tug = null; s.working = false; this.emit('done', { big: false, anyWorking: this.anyWorking }); break;   // Codex
      case 'Stop': { const big = s.count >= 3; this.reset(s); s.tug = null; s.working = false; this.emit('done', { big, anyWorking: this.anyWorking }); break; }
      case 'SessionEnd': this.reset(s); this.sessions.delete(e.session_id); this.emit('done', { big: false, anyWorking: this.anyWorking }); break;
    }
    return null;
  }

  // Forget recent actions. A verdict still in flight for the old epoch is ignored.
  reset(s) { s.acts = []; s.unjudged = 0; s.epoch++; if (s.drift) { s.drift = null; this.emit('calm'); } }
  get anyWorking() { return [...this.sessions.values()].some(s => s.working); }

  // Pressing Esc in Claude Code sends no event, so a session that goes silent is assumed to have stopped.
  sweep() {
    const now = this.now(), before = this.anyWorking;
    for (const [id, s] of this.sessions) {
      const silent = now - s.seen;
      if (s.drift && silent > 3 * 60e3) { this.reset(s); s.tug = null; }
      if (s.working && silent > 10 * 60e3) { s.working = false; s.tug = null; }
      if (silent > 24 * 3600e3) this.sessions.delete(id);
    }
    if (before && !this.anyWorking) this.emit('done', { big: false, anyWorking: false });
  }

  async consider(s) {
    if (!this.judge || !this.watching || s.busy || !s.asks.length || s.unjudged < this.every || this.now() - s.judgedAt < this.gapMs || this.now() < (this.paused[s.agent] || 0)) return;
    s.busy = true; this.checks++; s.unjudged = 0; s.judgedAt = this.now(); const epoch = s.epoch;
    let label; try { label = await this.judge(s.asks, s.acts, s.agent); } catch (err) { this.paused[s.agent] = this.now() + 10 * 60e3; this.emit('trouble', err); }   // offline or out of usage: don't keep asking
    finally { s.busy = false; }
    if (label === undefined || epoch !== s.epoch) return;
    if (label) { s.drift = oneLine(label, 40); this.emit('drift', s.drift); }
    else if (s.drift) { s.drift = null; this.emit('calm'); }
  }

  // You pulled the leash or shot the squirrel. Goes to the session that drifted, else whichever worked last. False = nobody to tell.
  tug(shot = false) {
    const live = [...this.sessions.values()].filter(s => s.working).sort((a, b) => (!!b.drift - !!a.drift) || b.seen - a.seen);
    const s = live[0]; if (!s) return false;
    const ask = s.asks.at(-1);
    s.tug = (shot ? 'The user shot down your side quest (sidesquirrel). ' : 'The user tugged your leash (sidesquirrel). ') +
      (s.drift ? `It looks like you wandered off into: ${s.drift}. ` : 'They think you may be wandering off task. ') +
      (ask ? `They asked for: "${oneLine(ask, 600)}". ` : '') +
      'Drop any side quest and get back to exactly that. This call was blocked only to get your attention; if it really is part of the request, run it again.';
    return true;
  }
}

function serve(brain, pipe) {
  if (process.platform !== 'win32') try { fs.unlinkSync(pipe); } catch {}
  const server = net.createServer(c => {
    let raw = ''; c.setEncoding('utf8'); c.on('error', () => {}); c.setTimeout(3000, () => c.destroy());
    c.on('data', d => {
      raw += d; if (raw.length > 1e5) return c.destroy();
      if (!raw.includes('\n')) return;
      let reply = null; try { reply = brain.handle(JSON.parse(raw)); } catch {}
      c.end(reply ? JSON.stringify(reply) : '');
    });
  });
  return new Promise((ok, no) => server.once('error', no).listen(pipe, () => ok(server)));
}
module.exports = { Brain, serve, describe };
