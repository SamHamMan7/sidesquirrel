# sidesquirrel

**You asked your coding agent for a bug fix. It's off chasing a side squirrel.**

A small dog sits in the corner of your screen and watches Claude Code while you do something else. When the agent wanders off task, a squirrel runs past carrying a sign with whatever it's *actually* doing. Tug the leash, or shoot the squirrel, and your agent is told to get back to work.

![A dachshund in the corner of the screen chases a squirrel holding a sign that says "inventing AuthFactory". The leash gets tugged: BAD DOG! A second squirrel, "writing SUMMARY.md", gets shot and floats away as a ghost.](demo/sidesquirrel.gif)

## Install

You need [Node.js](https://nodejs.org) 22 or newer and [Claude Code](https://code.claude.com).

```bash
npm install -g github:SamHamMan7/sidesquirrel
sidesquirrel connect     # let it watch Claude Code
sidesquirrel             # start the dog
```

The first start downloads Electron, which is over 100 MB.

Just want to play? Skip `connect`, then right-click the tray icon and pick **Release a pretend squirrel**.

## What it does

| Your agent | The dog |
|---|---|
| is working | sniffs around by its post |
| is off task | chases a squirrel labeled with the side quest |
| needs permission | barks |
| finishes | brings you a stick |
| fails its tests | leaves you something |

- **Tug the leash:** grab the red ring and flick. Works any time, squirrel or not.
- **Shoot the squirrel:** click it.

Either one blocks the agent's next step and reminds it what you asked for. The dog never moves your mouse or takes keyboard focus, and clicks pass through everything but the dog, the ring and the squirrel. Change its size from the tray icon.

## How it knows

At most once a minute, and only while your agent is taking steps, it asks Haiku whether the recent actions fit your request.

- **No API key:** it uses the `claude` command you're already signed in to.
- **Usage:** a typical check is about 1,200 tokens and counts toward your plan. The tray icon shows how many it has made.
- **What is sent:** your last three prompts and a short summary of recent actions, to Claude and nowhere else.
- **Turn it off:** from the tray icon, or start with `--no-judge`. Tugging still works.

`sidesquirrel connect` adds hooks to your Claude Code user settings and keeps a copy of the old file next to it. `sidesquirrel disconnect` removes them. If the dog isn't running, the hooks do nothing.

## Status

Early. Tested on Windows. macOS and Linux should mostly work but nobody has tried them yet, so reports and fixes are welcome.

```bash
git clone https://github.com/SamHamMan7/sidesquirrel && cd sidesquirrel
npm install
npm start
npm test
npm run clip     # re-renders the GIF above
```

Inspired by [OpenWhip](https://github.com/GitFrog1111/OpenWhip). Not affiliated with Anthropic.

MIT
