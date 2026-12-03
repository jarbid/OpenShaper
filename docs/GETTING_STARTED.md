# Contributing to OpenShaper: getting started

## Start here

Welcome, and thanks for wanting to help. You don't need to be a software developer to help build OpenShaper, a free surfboard CAD. Pick something small, use an AI coding tool, and check the result yourself. Try the [live app](https://openshaper.com/app) first, then grab the [code on GitHub](https://github.com/jarbid/OpenShaper).

Good first contributions:

- A board template for the New Board chooser ([steps here](../CONTRIBUTING.md#submitting-a-board-template))
- Clearer help pages or wording
- A small interface annoyance, especially on phones
- A fix for a file that won't import or export properly
- A good bug report, with steps and the board file

## Get it running

You need Git, a GitHub account, [Node.js](https://nodejs.org) 22.12 or newer, and an AI coding tool such as Claude Code. Fork the repo on GitHub, then run:

```sh
git clone https://github.com/YOUR-USERNAME/OpenShaper.git
cd OpenShaper
corepack enable    # sets up pnpm, the package manager
pnpm install
pnpm dev
```

Open `http://localhost:5173/app` and you're running your own copy. If a step fails, paste the whole error into your AI tool.

## Where things live

| You want to change            | Look in                            |
| ----------------------------- | ---------------------------------- |
| Screens, panels and dialogs   | `apps/web/src`                     |
| Sidebar tabs and tools        | `apps/web/src/sidebar-sections.ts` |
| Keyboard shortcuts            | `apps/web/src/shortcuts.ts`        |
| Editing actions and undo      | `packages/store`                   |
| 2D editors                    | `packages/render2d`                |
| 3D view                       | `packages/render3d`                |
| Opening and saving files      | `packages/io`                      |
| STEP, STL, DXF and PDF export | `packages/export`                  |
| New Board templates           | `apps/web/src/templates.ts`        |
| Help pages                    | `apps/web/src/pages/docs`          |
| Board geometry and maths      | `packages/kernel` (ask first)      |

For the fuller map, read [ARCHITECTURE.md](../ARCHITECTURE.md).

## Vibe-code a feature

1. **Open an issue first.** Say what you want to build and who it helps, so you can get some guidance before you start.
2. **Make a branch.** Run `git checkout -b my-feature`.
3. **Brief your AI.** Claude Code reads `.claude/CLAUDE.md` by itself. Point other tools at that file and `AGENTS.md`.
4. **Get a plan before any code.** Use the prompt below.
5. **Build in small steps.** Try each one in the browser, at desktop and phone widths.
6. **Read what changed.** If you can't follow a change, ask the AI to explain it or remove it.

Starter prompt:

```text
I'm new to this repo. I want to add: [feature, who it helps, how I'll know it works].

Read AGENTS.md, .claude/CLAUDE.md and ARCHITECTURE.md first.
Don't write code yet. Tell me:
1. Which files you'd change, and why
2. The smallest version worth shipping
3. Anything that touches geometry, file formats or existing behaviour

Wait for my OK, then build in small steps with tests.
```

## A few ground rules

- **Open an issue before touching geometry.** Changes in `packages/kernel` need the maths explained in writing before any code.
- **Keep the core clean.** `kernel`, `io` and `units` never use React, Three.js or browser APIs.
- **Make edits undoable.** Add board changes to `packages/store/src/edits.ts` and apply them through the store's `commit`.
- **Respect the unit selector.** Never hard-code mm, cm or inches. Use the helpers in `apps/web/src/format.ts`.
- **Tail is at x = 0.** The nose points towards positive x.
- **Keep it free and in the browser.** No accounts, servers or paywalls.
- **Never loosen a test to make it pass.** Fix the cause.
- **Document new features.** New shortcuts, templates, fin setups and export formats need a help entry, or the automated checks fail.

## Send it in

Run the main checks, and have your AI fix anything that fails:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Commit, push your branch to your fork, and open a pull request against `main`. Include:

- A title like `feat(export): add STEP output`
- The problem it solves and how, plus a link to your issue
- Screenshots or a short recording of anything visible
- Which checks you ran
- A sample board file for import or geometry bugs

GitHub also runs browser tests on your pull request. Small, focused pull requests are easiest to review. Contributions are licensed [GPL-3.0-or-later](../LICENSE), like the rest of the project.
