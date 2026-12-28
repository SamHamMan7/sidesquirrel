#!/usr/bin/env node
const { spawn } = require('child_process');
const path = require('path');
const args = process.argv.slice(2), cmd = args[0];
if (cmd === 'connect' || cmd === 'disconnect') {
  try {
    const f = require('../src/connect.js')[cmd]();
    console.log(cmd === 'connect' ? `Connected. Added hooks to ${f}\nNew Claude Code sessions will show up. Undo with: sidesquirrel disconnect` : `Disconnected. Removed the dog's hooks from ${f}`);
  } catch (e) { console.error(e.message); process.exit(1); }
  process.exit(0);
}
if (args.includes('--help') || args.includes('-h')) {
  console.log(`sidesquirrel                      start the dog (bottom right of your screen)
sidesquirrel connect              let it watch Claude Code (adds hooks to your user settings)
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
  setTimeout(() => { console.log('The dog is out, bottom right of your screen. Use its tray icon to connect, resize or quit.'); child.unref(); process.exit(0); }, 2500);
}
