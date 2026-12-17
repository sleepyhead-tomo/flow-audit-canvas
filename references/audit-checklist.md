# The audit, step by step

## The six checks

Every step gets all six. For each one, look on screen first, then in the code, then record `found`, `clear`, `na` or `untested` in the step's `checks`.

| Key | Ask | Where to look |
|---|---|---|
| `empty` | What does this step show with no data, one item, or far too many? Is the first-time user told what to do? | The empty state, the list with 0 and with hundreds of rows, long names, missing optional fields. |
| `error` | What happens when the action fails? Does the user see why and what to do? Is anything half-saved? | The request's error branch, validation messages, a faked 500 and a faked network failure. |
| `permission` | Who may do this, and what do the others see? Can a signed-out or wrong-role user reach it by address? | Role checks on the server, the same screen as another role, a link from another account. |
| `limit` | Which quotas, rate limits, sizes, costs or counts apply? Is the user told before hitting them, and what happens at the limit? | Constants and config in the code, the screen at the limit. |
| `stale` | Can what is shown be out of date? How would the user know, and what happens when they act on old data? | Caches, polling intervals, "last updated" labels, a record changed in another tab. |
| `concurrent` | What if two people, or a person and an automated job, act on the same thing at once? | Version checks, locks, last-write-wins saves, double submits. |

`na` is for a check that cannot apply (a signed-out page has no "two at once"). It is not for a check you did not get to: that is `untested`.

## Three kinds of note

- **Edge case**: a special case or rule that holds at this step. Neutral. "The list hides archived items."
- **Potential flaw**: something a user will trip over or that can go wrong. Rate it:
  - `high`: data is lost or wrong, a user is locked out or misled about something that matters, or the goal cannot be reached and nothing says why.
  - `medium`: a user is slowed down, confused, or has to work around it, and can recover.
  - `low`: rough, and unlikely to change what the user does.
- **Bottleneck**: where the flow waits. On a person outside the team, on a manual step, on a job with no progress, on something done one at a time that comes in batches. State what is waited on. A bottleneck is a judgement from reading and trying, not a measurement; `meta.sources` says so.

Write each note for someone who has not seen the code: what happens, to whom, at which point. One or two sentences. No file names in the text; they go in `ref`.

## Evidence

- Every behaviour you state comes from a screen you captured, a line you read, or a document, and is labelled that way. Read the line again before you cite it.
- A `code` note cites the line where the behaviour is decided (the check, the limit's constant, the branch), not the top of the file.
- If you believe something and could not confirm it, write it as `untested` and say what was not tried. An honest `untested` note is useful; a confident wrong one costs the reader's trust in the whole canvas.
- Numbers (limits, prices, intervals) are copied from the code or the screen, never recalled.

## Second review of high flaws

Before the build, every flaw rated `high` goes to a second reviewer who has not seen your reasoning: a fresh subagent. Give it the note text, the step it belongs to, the `ref`, the screenshot path if any, and the project root. Ask it to try to refute the finding: read the cited lines and whatever calls them, look for a guard elsewhere that prevents the problem, and answer with a verdict and one sentence of reasoning.

- `confirmed`: add `"verified": {"verdict": "confirmed", "by": "second reviewer", "note": "<its reasoning>"}`.
- `refuted`: remove the note, or rewrite it as what is actually true.
- `partly` or `unsure`: lower the severity to `medium` and correct the text.

Send all high flaws in one request. Do not write `verified` yourself; the validator cannot tell, the reader will.

When subagents are not available, say so to the user, lower the high flaws to `medium`, and state in `meta.sources` that no second review was done.
