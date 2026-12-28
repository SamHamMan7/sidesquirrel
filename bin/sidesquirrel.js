#!/usr/bin/env node
const { spawn } = require('child_process');
const path = require('path');
const args = process.argv.slice(2), cmd = args[0];
if (cmd === 'connect' || cmd === 'disconnect') {
  const C = require('../src/connect.js'), on = cmd === 'connect', pick = args[1];
  if (pick && !C.AGENTS[pick]) { console.error(`I only know: ${Object.keys(C.AGENTS).join(', ')}`); process.exit(1); }
  for (const a of pick ? [pick] : on ? C.found() : Object.keys(C.AGENTS)) try {
    if (!on && !C.connected(a)) continue;
    const f = C[cmd](a); console.log(on ? `Connected to ${C.AGENTS[a].name}. Added hooks to ${f}` : `Disconnected from ${C.AGENTS[a].name}. Removed the dog's hooks from ${f}`);
    if (on) console.log(a === 'codex' ? '  One more step: open Codex, type /hooks and trust them. Codex ignores them until you do.' : '  Sessions you start from now on will show up.');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
  if (on) console.log('Undo with: sidesquirrel disconnect');
  return;
}
if (args.includes('--help') || args.includes('-h')) {
  console.log(`sidesquirrel                      start the dog (bottom right of your screen)
sidesquirrel connect              let it watch Claude Code and Codex (adds hooks to your user settings)
sidesquirrel connect codex        just one of them: claude or codex
sidesquirrel disconnect           remove those hooks
sidesquirrel squirrel ["label"]   release a pretend squirrel; nothing is sent to your agent
sidesquirrel fetch                make it bring you a stick
sidesquirrel quit                 put it away
--no-judge                        never call the small model; tugging still works
--foreground                      stay in this terminal and print what happens`);
  process.exit(0);
}
const talk = ['squirrel', 'fetch', 'accident', 'quit'].includes(cmd), stay = talk || args.includes('--foreground');
const env = { ...process.env, SIDESQUIRREL_NODE: process.execPath }; delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(require('electron'), [path.join(__dirname, '..'), ...args], stay ? { stdio: 'inherit', env } : { stdio: 'ignore', detached: true, env });
if (stay) {
  child.on('exit', code => process.exit(code ?? 0));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill());
} else {
  // It runs on its own so closing the terminal doesn't kill the dog. Wait a moment to catch a failed start.
  child.on('error', e => { console.error('Could not start:', e.message); process.exit(1); });
  child.on('exit', code => { if (code) console.error('It stopped right away. See why with: sidesquirrel --foreground'); else console.log('The dog is already out.'); process.exit(code ? 1 : 0); });
  setTimeout(() => { console.log('The dog is out, bottom right of your screen. Right-click it to connect, resize or quit.'); child.unref(); process.exit(0); }, 2500);
}
