// A per-user pipe rather than a localhost port, so web pages can't talk to the dog (its replies reach your agent).
const os = require('os'), path = require('path'), fs = require('fs');
const user = os.userInfo().username.replace(/[^\w.-]/g, '_');
module.exports = () => {
  if (process.env.SIDESQUIRREL_PIPE) return process.env.SIDESQUIRREL_PIPE;
  if (process.platform === 'win32') return `\\\\.\\pipe\\sidesquirrel-${user}`;
  const dir = path.join(os.homedir(), '.sidesquirrel'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return path.join(dir, 'sock');
};
