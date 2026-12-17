# flow.json

The one file you write for a review. `build.mjs` turns it into the canvas; the template is never edited. A complete, valid example: `examples/demo/.flow-audit/reviews/invoicing/flow.json`.

```json
{
  "meta": {
    "title": "Invoicing in Tiny Invoices",
    "lang": "en",
    "viewport": { "width": 1440, "height": 900 },
    "summary": "Optional paragraph for the summary panel.",
    "sources": "When and where the screens were captured, as which account, and what was not run."
  },
  "actors": [{ "id": "owner", "label": "Owner", "description": "Who this is.", "color": "blue" }],
  "panels": [{ "title": "Invoice statuses", "states": ["Draft", "Sent", "Paid"], "text": "Optional note." }],
  "goals": [
    {
      "id": "get-paid",
      "title": "Get an invoice to the client",
      "outcome": "What is true for the user when the goal is reached.",
      "bottleneck": "Optional: the main thing that slows this goal down.",
      "steps": [ /* step */ ],
      "branches": [{ "from": "open", "label": "Delete instead", "rejoin": "list", "steps": [ /* step */ ] }]
    }
  ]
}
```

## meta

| Field | Required | Notes |
|---|---|---|
| `title` | yes | Shown as the heading and in the toolbar. |
| `lang` | no | `"en"` (default) or `"id"`. Sets every built-in label. Write your own text in the same language. |
| `viewport` | no | The size the screenshots were taken at. Default 1440×900. |
| `summary` | no | One short paragraph at the top of the summary panel. |
| `sources` | yes | The footer. Date, environment, account, sample data, and everything that was not run. |

## actors

Everyone and everything that does a step: user roles, the system, an outside party. `color` is one of `blue purple teal orange gray slate pink green`.

## panels

Optional extra panels in the header row. `states` draws a row of status boxes joined by arrows; `text` is a note under it. Use one for a status lifecycle or a rule that applies to the whole flow.

## goals, steps, branches

A goal is something a user wants to get done, not a screen. Its `steps` are the main line, left to right.

A **branch** leaves the main line after the step named in `from` and is drawn as its own row underneath, joined by a dashed wire. `rejoin` (optional) names the main step it returns to. `from` and `rejoin` must be main steps of the same goal; branches cannot be nested. Use a branch for an alternative route, a failure path with its own screens, or a detour. A single odd state of one screen is a note, not a branch.

### Step

```json
{
  "id": "send",
  "actor": "owner",
  "title": "Click \"Send to client\"",
  "shot": "04-invoice",
  "caption": "One click, no confirmation. The status becomes Sent.",
  "checks": { "empty": "na", "error": "found", "permission": "clear", "limit": "untested", "stale": "found", "concurrent": "untested" },
  "notes": [ /* note */ ]
}
```

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Unique across the whole flow. |
| `actor` | yes | An actor id. |
| `title` | yes | What the actor does, as an action. |
| `shot` | one of | File name in `shots/` without extension. |
| `noShot` | the two | `"no-screen"` (happens outside the app or inside the system), `"capture-failed"` (there is a screen, the capture failed), `"third-party"` (needs a real outside service), `"would-change-data"` (the screen only appears after something is saved, sent or deleted, and that was not allowed). `noShotDetail` adds one line of explanation. |
| `caption` | no | What the screen shows. One or two sentences. |
| `checks` | yes | All six keys, see below. |
| `notes` | no | Zero or more notes. |

One screenshot may be used by more than one step or note.

### checks

Six keys, every step: `empty`, `error`, `permission`, `limit`, `stale`, `concurrent`. What each one asks is in [audit-checklist.md](audit-checklist.md). Each value is one of:

| Value | Meaning | Rule |
|---|---|---|
| `found` | You looked and there is something to say. | A note on this step must carry `"check": "<key>"`. |
| `clear` | You looked and the app handles it. | |
| `na` | The question does not apply to this step. | |
| `untested` | You could not look. | Counted and shown in the canvas summary. |

The link runs both ways: a note with `"check": "error"` requires `checks.error` to be `found` on its step, and a `found` check requires such a note. When the case has its own branch, keep the check `found` and put a one-line edge note on the step that says where the flow goes.

### Note

```json
{
  "type": "flaw",
  "severity": "high",
  "check": "concurrent",
  "source": "code",
  "ref": ["app/server.mjs:70", "app/server.mjs:82"],
  "text": "One or two plain sentences.",
  "shot": "e-send-fails",
  "shotCaption": "Optional line under the picture.",
  "verified": { "verdict": "confirmed", "by": "second reviewer", "note": "optional" }
}
```

| Field | Required | Notes |
|---|---|---|
| `type` | yes | `edge` (a special case or rule), `flaw` (a weakness), `bottleneck` (where work stalls). A step with a bottleneck note gets the red frame. |
| `severity` | flaws only | `high`, `medium`, `low`. |
| `check` | when it answers a check | The checklist key this note belongs to. |
| `source` | yes | See the table below. |
| `ref` | for `code` and `doc` | String or list. |
| `text` | yes | Under 420 characters. |
| `shot`, `shotCaption` | no | A picture of the state the note describes. |
| `verified` | high flaws | Filled in from the second reviewer's verdict. |
| `highlight` | no | `true` puts the note in "Biggest findings" on the front page. High flaws are always there; use this for the few other notes a reader must not miss, five at most. |

### source

| Value | Use when | Rule the validator enforces |
|---|---|---|
| `seen` | The state is visible in a screenshot you captured. | The note or its step must have a `shot`. |
| `code` | You read it in the source. | `ref` is `path:line` or `path:line-line`, relative to the project root; the file and line must exist. |
| `doc` | You read it in a spec or document. | `ref` is the document path or address. |
| `simulated` | The screenshot was produced with a faked response. | The note's `shot` must be one captured with `mock`. |
| `untested` | You think it is so and could not confirm it. | None. Say in the text what was not tried. |

Pick the weakest label that is true. A behaviour you read in code and did not see is `code`, even when you are sure.

## What the validator refuses

`node scripts/validate.mjs <reviewDir> --project <projectRoot>` lists every problem with its place in the flow. The build runs the same checks and then measures the page: images that did not load, boxes that overlap, text that spills, wires that cross a card, and images not embedded in a standalone file. A canvas that fails is not delivered.
