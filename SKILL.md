---
name: flow-audit-canvas
description: Use when asked to review, audit or map the user flow or user journey of a feature in a running web app, to find its edge cases, flaws or bottlenecks, or to produce a flow canvas or flow breakdown with screenshots for a PM, designer or team. Also for updating or rebuilding an earlier flow audit.
---

# Flow Audit Canvas

Audits one feature's user flow and delivers it as a single pannable HTML canvas: one row per user goal, a screenshot per step, and notes on each step for edge cases, potential flaws and bottlenecks.

**Core principle:** you write one data file; scripts build and check the canvas. Every note says where it came from, and nothing you could not back up is stated as fact.

Run the scripts from this skill's folder, through `node`. Paths below are relative to it.

## Workflow

1. **Project config.** If `<project>/.flow-audit/config.json` is missing, run `node scripts/init.mjs <projectRoot> <slug>` and fill the config in: [references/project-config.md](references/project-config.md). Read the repository first, then ask the user once for what it does not answer. If the config exists, run the same command to add the review folder and reuse it.
2. **Read the feature.** Routes, screens, roles, statuses, limits, and the specs in the config's `docs`. Note file and line as you go; you will cite them.
3. **Break it into goals.** A goal is something a user wants done ("get an invoice to the client"), with the outcome that makes it done. Test each one: would a user open the app just for this? "See the list" and "click Send" fail the test; they are steps inside a goal, each an action by one actor. Alternative routes and failure paths with their own screens are branches. Tell the user the goal list in a few lines, then continue.
4. **Capture.** Write `shots.json`, run `capture.mjs check`, then `capture.mjs shots`: [references/capture.md](references/capture.md). Open every picture and confirm it shows what you meant.
5. **Audit every step.** Fill all six `checks` and write the notes: [references/audit-checklist.md](references/audit-checklist.md). Write `flow.json`: [references/data-format.md](references/data-format.md).
6. **Second review.** Send every `high` flaw to a fresh subagent that tries to refute it, and record its verdict (audit-checklist.md, last section).
7. **Front page.** High flaws appear under "Biggest findings" by themselves. If the review has none, or a bottleneck or medium flaw matters more than its rating shows, mark up to five notes with `"highlight": true`.
8. **Build.** `node scripts/build.mjs <reviewDir> --project <projectRoot>`. Fix every error and rebuild until it reports none. Open the built canvas and look at it. Then run it again with `--standalone`: that writes `<title>-flow-canvas.html`, the one file to send. `canvas.html` beside it is the preview and needs the `shots/` folder.
9. **Report.** The file path, the goal and note counts, the high flaws in one line each, and what was not covered: checks left `untested`, steps without a picture, anything not run.

## Rules

| Rule | Why |
|---|---|
| Write `flow.json` and `shots.json` only. Never edit `assets/canvas.html` or write HTML yourself. | The template is shared by every review; a hand-edited canvas skips validation. |
| Every step carries all six checks. `na` means it cannot apply; a check you did not get to is `untested`. | Permission, stale data and two-at-once are the checks that get skipped when nothing forces them. |
| A note read from code cites `path:line` of the line that decides the behaviour. | A reader can check it in ten seconds; without it they cannot check it at all. |
| Label each note with the weakest source that is true: `seen`, `code`, `doc`, `simulated`, `untested`. | One confident wrong note costs the reader's trust in all of them. |
| Do not create, send, delete or save anything to get a picture. Find the state in existing data, open a dialog without confirming, or fake the response with `mock`. | Reviews run against data other people use, and test rows end up in the screenshots. |
| Data may change only when the config says `mutations: "local-only"`, the address is localhost, and the shot says `mutates: true`. | The user has to have said the local database can be re-seeded. |
| Credentials go in `.flow-audit/.env.local` and nowhere else. | Shot plans, canvases and this skill get shared. |
| A validator or layout error means the review is missing something. Fix the review; do not relabel a note to get past the check. | The checks are the reader's guarantee. |
| The canvas shows whatever the screenshots show. Do not upload it or its pictures to outside services. | It can hold customer data. |

## Language

Write titles, captions and notes in the language the user writes in. Set `meta.lang` to `"id"` or `"en"` for the built-in labels. Plain sentences a PM can read without the code: what happens, to whom, at which point.

## When something is in the way

| Situation | Do |
|---|---|
| The app does not answer | Start it with the config's `start` command; if it cannot run, capture on the next environment. |
| A role cannot sign in | Ask the user to run `capture.mjs login <role>` once. Until then build that role's steps with `noShot: "capture-failed"`. |
| A state needs a server error, a slow answer or a failed network | `mock` it and label the note `simulated`. |
| A step needs a real outside service | `noShot: "third-party"`; source the note from code or mark it `untested`. |
| Playwright is not found | `npm install --prefix <this skill's folder>`, once. The scripts use installed Chrome; without Chrome also run `npx playwright install chromium` there. |
| No subagent available for the second review | Tell the user, lower high flaws to `medium`, and say so in `meta.sources`. |
| Updating an earlier review | Edit its `flow.json`, re-take changed shots with `--only`, rebuild. |

## Example

`examples/demo/` holds a fake app and a complete review of it: config, shot plan, flow data. `npm run demo` starts the app.
