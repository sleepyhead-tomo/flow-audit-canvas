# flow-audit-canvas

An agent skill that audits a feature's user flow and delivers it as one HTML canvas you can pan and zoom, in the manner of a design board.

- One row per user goal, read left to right, with branches drawn underneath.
- A screenshot for each step, taken from the running app.
- Notes on each step: edge cases, potential flaws (high, medium, low) and bottlenecks.
- Every note says where it comes from: seen on screen, read from code (with file and line), read from a document, simulated, or not tried.
- A front page with the biggest findings, a bottleneck map and counts; filters for flaw severity, note type and source.
- One self-contained file to send, with the screenshots shrunk and embedded.

The agent writes a single data file. A fixed template renders it, and a validator refuses a canvas with a missing screenshot, a code note without file and line, a high-severity flaw nobody re-checked, an unfilled checklist, overlapping boxes or an image that is not embedded.

## Install

The skill is the repository. Link or clone it into your agent's skills folder:

```bash
git clone https://github.com/sleepyhead-tomo/flow-audit-canvas.git ~/.claude/skills/flow-audit-canvas
```

Screenshots need Playwright. The scripts use the copy in the project under review when there is one; otherwise install it next to the skill once:

```bash
npm install --prefix ~/.claude/skills/flow-audit-canvas
```

Node 20 or later. Chrome is used when installed, otherwise run `npx playwright install chromium`.

## Use

Ask the agent, in a project with a web app it can run:

> Review the user flow of the invoicing feature and give me the flow canvas.

The first time in a project it asks how to start the app, which test accounts and sample data to use, and where the specs are. The answers are kept in `<project>/.flow-audit/config.json`, which git ignores along with the screenshots and saved sign-ins. Passwords go in `.flow-audit/.env.local` and are never written into the skill, a shot plan or a canvas.

## What it will not do

- Fix the problems it finds. It is a review.
- Change data, unless the project config allows it and only on a local database. Error states are photographed by faking the server's answer in the browser, and labelled as simulated.
- Photograph flows that need a real outside service. Those steps are kept, without a picture.
- Replace testing with real users. A bottleneck here is a judgement from reading the code and trying the screens, not a measurement.

## Try it on the demo

```bash
npm install
cp examples/demo/.flow-audit/.env.local.example examples/demo/.flow-audit/.env.local
npm run demo &                         # a fake invoicing app on localhost:4173
R=examples/demo/.flow-audit/reviews/invoicing
node scripts/capture.mjs shots $R --config examples/demo/.flow-audit/config.json
node scripts/build.mjs $R --project examples/demo --standalone
npm test
```

## Layout

```
SKILL.md              what the agent follows
references/           data format, project config, capture, the audit checklist
assets/canvas.html    the fixed template
scripts/              init, capture, validate, build
examples/demo/        a fake app and a complete review of it
tests/                validator tests
```

A canvas contains whatever its screenshots show, so treat one made from real data as you would the data.

## License

MIT. See [LICENSE](LICENSE).
