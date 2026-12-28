# sidesquirrel

[![tests](https://github.com/SamHamMan7/sidesquirrel/actions/workflows/test.yml/badge.svg)](https://github.com/SamHamMan7/sidesquirrel/actions/workflows/test.yml)

**You asked your coding agent for a bug fix. It's off chasing a side squirrel.**

A small dog sits in the corner of your screen and watches Claude Code or Codex while you do something else. When the agent wanders off task, a squirrel runs past carrying a sign with whatever it's *actually* doing. Tug the leash, or shoot the squirrel, and your agent is told to get back to work.

![A dachshund in the corner of the screen chases a squirrel holding a sign that says "inventing AuthFactory". The leash gets tugged: BAD DOG! A second squirrel, "writing SUMMARY.md", gets shot and floats away as a ghost.](demo/sidesquirrel.gif)

## Install

Made for Windows. macOS and Linux are experimental. You need [Node.js](https://nodejs.org) 22 or newer, and [Claude Code](https://code.claude.com) or [Codex](https://learn.chatgpt.com/docs/codex).

```bash
npm install -g github:SamHamMan7/sidesquirrel
sidesquirrel
```

Then right-click the dog and tick **Connect to Claude Code** or **Connect to Codex**. (Its tray icon has the same menu.) The first start downloads Electron, which is over 100 MB.

**Codex needs one more step:** type `/hooks` in Codex and trust the dog's hooks. Codex ignores them until you do.

Just want to play? Don't connect it, and pick **Release a pretend squirrel** instead.

## What it does

| Your agent | The dog |
|---|---|
| is working | sniffs around by its post |
| is off task | chases a squirrel labeled with the side quest |
| needs permission | barks |
| finishes | brings you a stick |
| fails its tests (Claude Code only) | leaves you something |

- **Tug the leash:** grab the red ring and flick. Works any time, squirrel or not.
- **Shoot the squirrel:** click it.

Either one blocks the agent's next step and reminds it what you asked for. The dog never moves your mouse or takes keyboard focus, and clicks pass through everything but the dog, the ring and the squirrel. Right-click the dog to change its size.

## How it knows

At most once a minute, and only while your agent is taking steps, it asks a small model whether the recent actions fit your request: Haiku for Claude Code, GPT-6 Luna for Codex.

- **No API key:** it uses the `claude` or `codex` command you're already signed in to.
- **Usage:** a check counts toward your plan. A typical one is about 1,200 tokens with Claude Code and 9,000 with Codex, which always sends its own long instructions along. The right-click menu shows how many it has made.
- **What is sent:** your last three prompts and a short summary of recent actions, to the maker of the agent you're using and nowhere else. Codex work never goes to Claude, or the other way round.
- **Out of usage or offline?** It stops asking for 10 minutes at a time.
- **Turn it off:** from the right-click menu, or start with `--no-judge`. Tugging still works.

Connecting adds hooks to your user settings (`~/.claude/settings.json` or `~/.codex/hooks.json`) and keeps a copy of the old file next to it. If the dog isn't running, the hooks do nothing. If `claude` or `codex` is installed somewhere unusual, set `SIDESQUIRREL_CLAUDE` or `SIDESQUIRREL_CODEX` to its full path.

## Uninstall

```bash
sidesquirrel quit
sidesquirrel disconnect     # do this first, or your agents will look for hooks that are gone
npm uninstall -g sidesquirrel
```

## Status

Early. macOS and Linux are experimental: there are automated tests for both, but nobody has used it there by hand yet, so reports and fixes are welcome.

```bash
git clone https://github.com/SamHamMan7/sidesquirrel && cd sidesquirrel
npm install
npm start
npm test             # logic, hooks and settings
npm run test:app     # the real app, invisible, with a pretend mouse and a pretend Claude
npm run test:agents  # the real Claude Code and Codex, with a pretend model, so no account needed
npm run test:cli     # starting and quitting from the command line (GitHub only)
npm run clip         # re-renders the GIF above
```

Inspired by [OpenWhip](https://github.com/GitFrog1111/OpenWhip). Not affiliated with Anthropic or OpenAI.

MIT
