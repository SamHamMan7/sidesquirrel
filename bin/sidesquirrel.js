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
--no-judge                  never call the small model; tugging still works`);
  process.exit(0);
}
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(require('electron'), [path.join(__dirname, '..'), ...args], { stdio: 'inherit', env });
child.on('exit', code => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill());
