# Capturing screenshots

`shots.json` in the review folder lists what to photograph. `capture.mjs` signs in per role, opens each shot in a fresh page, and writes `shots/<name>.png` plus `capture-report.json`.

```bash
node scripts/capture.mjs check --config <config>                      # does the app answer, can each role sign in
node scripts/capture.mjs shots <reviewDir> --config <config>           # all shots
node scripts/capture.mjs shots <reviewDir> --config <config> --only a,b  # re-take some
node scripts/capture.mjs login <role> --config <config>                # the user signs in by hand, once
```

Add `--env <name>` to force an environment.

The file is `{"shots": [ ... ]}`, one object per screenshot.

## A shot

```json
{
  "name": "e-send-fails",
  "as": "owner",
  "url": "/invoices/{invoice.draft}",
  "mock": [{ "match": "**/api/invoices/*/send", "method": "POST", "status": 500, "json": { "ok": false } }],
  "actions": [{ "click": { "role": "button", "name": "Send to client" } }],
  "expect": { "text": "Sending failed. The invoice is still a draft." },
  "clip": { "around": { "text": "Sending failed" }, "minWidth": 900, "minHeight": 260 }
}
```

| Field | Notes |
|---|---|
| `name` | File name. Number the main screens (`01-login`), prefix states with `e-`. |
| `as` | A role from the config. |
| `url` | Path on the app. `{name}` is filled from the config's `vars`. |
| `actions` | Done in order after the page loads. |
| `expect` | A locator that must be visible before the picture is taken. Use it whenever the shot depends on an action: a shot of the wrong state is worse than no shot. |
| `clip` | Crop. `{"around": locator, "pad", "minWidth", "minHeight", "maxHeight"}` or `{"x","y","width","height"}`. Without it the whole viewport is captured. |
| `fullPage` | `true` captures the whole scrolling page. |
| `mock` | Faked responses, see below. Marks the shot as simulated. |
| `mutates` | `true` lets this shot's requests change data, where the config allows it. |
| `settleMs` | Overrides the config's wait for this shot. |

**Locators**: `{"role": "button", "name": "Save"}`, `{"text": "…"}`, `{"label": "…"}`, `{"placeholder": "…"}`, `{"testId": "…"}`, `{"css": "…"}`. Add `"exact": true`, `"nth": 2` or `"nth": "last"`, `"hasText": "…"`. A value written `"/…/i"` is a regular expression. Prefer role and text: they survive restyling.

**Actions**: `{"click": locator}`, `{"hover": locator}`, `{"fill": locator, "value": "…"}`, `{"type": "…"}`, `{"press": "End"}`, `{"selectText": locator}`, `{"scrollTo": locator}`, `{"waitFor": locator}`, `{"goto": "/path"}`, `{"wait": 800}`. Any action takes `"wait"` (pause after it, default 400 ms) and `"optional": true`.

## Getting states on screen without changing anything

In order of preference:

1. **Find the state in existing data.** An empty project, a record in each status, an address that does not exist, a link that was revoked. Ask the user for sample ids and put them in `vars`.
2. **Open, don't confirm.** A confirmation dialog, a menu, a hover state, a validation message that appears before anything is sent.
3. **Fake the response.** `mock` answers a request in the browser, so the server is never reached: `{"match": "**/api/thing*", "method": "POST", "status": 500, "json": {...}}`, or `"body"` with `"contentType"`, `"abort": true` for a network failure, `"delayMs"` for a slow answer. `match` is a URL glob. Notes that use the picture get `source: "simulated"`, and the caption should say what was faked. Read the client code first so the faked answer has the shape the app expects.
4. **Change data locally**, only where the config allows it (`mutations: "local-only"` on localhost) and the shot says `"mutates": true`.
5. **Leave it without a picture.** A screen that only appears after data is changed gets `noShot: "would-change-data"`; a flow that needs a real outside service gets `noShot: "third-party"`. Their notes are sourced from code or marked `untested`.

## Reading the report

`capture-report.json` has one entry per shot: `ok`, `simulated`, `error`, `finalUrl`, and `blocked` (write requests the browser stopped). After a run:

- A failed shot: fix the locator or the address and re-take it with `--only`. If it cannot be captured, set the step to `noShot: "capture-failed"` with a `noShotDetail`.
- A `blocked` entry on a shot you expected to be a plain read: the page fired a write on load or on your action. Look at the picture; it may show an error caused by the block. If the request only reads, add it to `readOnlyRequests`.
- Look at every picture before using it. Check that it shows the state the note describes.

## When sign-in fails

Follow the order; do not skip ahead.

1. Test account from the config (`form` or `request`), credentials in `.env.local`.
2. Ask the user to run `capture.mjs login <role>` and sign in by hand once. The session is saved locally and reused.
3. If the local app cannot run at all, add the staging address as the next environment and capture there, with `mutations: "never"`.
4. If none works for a role, its steps are built without pictures (`noShot: "capture-failed"`), their notes come from code, and `meta.sources` says so.
