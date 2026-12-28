#!/usr/bin/env node
// Claude Code and Codex run this on each event. It passes a summary to the dog and prints the reply, if any.
// If the dog isn't running, or anything goes wrong, it stays silent and the agent carries on as normal.
if (process.env.SIDESQUIRREL_JUDGE) process.exit(0);
const net = require('net');
setTimeout(() => process.exit(0), 1500).unref();
const clip = (v, n) => typeof v === 'string' ? v.slice(0, n) : undefined;
let raw = '';
process.stdin.setEncoding('utf8').on('data', d => raw += d).on('end', () => {
  let e; try { e = JSON.parse(raw); } catch { process.exit(0); }
  const input = {}; let from = e.tool_input || {};
  if (e.tool_name === 'apply_patch' && typeof from.command === 'string') {     // Codex edits files with one big patch
    const files = [...from.command.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map(m => m[1].trim());
    if (files.length) from = { file_path: files.join(', '), content: from.command.split('\n').filter(l => /^[+-]/.test(l)).join(' ') };
  }
  for (const k of ['command', 'file_path', 'notebook_path', 'pattern', 'path', 'url', 'query', 'description', 'prompt', 'new_string', 'content']) if (from[k]) input[k] = clip(from[k], 300);
  const msg = { agent: process.argv.includes('--codex') ? 'codex' : 'claude', hook_event_name: e.hook_event_name, session_id: e.session_id, agent_id: e.agent_id, prompt: clip(e.prompt, 4000), tool_name: e.tool_name, tool_input: input, notification_type: e.notification_type };
  const s = net.connect(require('../src/pipe.js')());
  let out = '';
  s.on('error', () => process.exit(0));
  s.setTimeout(700, () => process.exit(0));
  s.on('connect', () => s.write(JSON.stringify(msg) + '\n'));
  s.on('data', d => out += d).on('end', () => process.stdout.write(out, () => process.exit(0)));
});
