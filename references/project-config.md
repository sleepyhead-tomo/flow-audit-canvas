# Project config

Everything the skill needs to know about one project lives in `<project>/.flow-audit/config.json`. It is asked once and reused by every later review. `node scripts/init.mjs <projectRoot> <slug>` creates the folder, a starting config, an empty `.env.local`, and a `.gitignore` that keeps the whole folder out of git.

```
<project>/.flow-audit/
  config.json            what is below
  .env.local             test-account credentials, NAME=value
  sessions/              saved sign-ins, one per environment and role
  reviews/<slug>/        flow.json, shots.json, shots/, capture-report.json, the built canvas
```

## Filling it in

Find what you can in the repository first (README, dev scripts, seed data, e2e tests, auth routes). Ask the user only for what the repository does not answer, in one message:

1. How is the app started locally and on which address? Is there a staging address to fall back to?
2. Which roles matter for this flow, and is there a test account for each?
3. Which sample data (project, record, share link) should the screenshots use?
4. Where are the specs or product documents?
5. May the review change data in a local database that can be re-seeded? The default is no.

Put credentials the user gives you in `.env.local`, never in `config.json`, a script, the shot plan or the canvas.

## Fields

```json
{
  "name": "my-app",
  "projectRoot": "..",
  "environments": [
    { "name": "local", "baseUrl": "http://localhost:3000", "start": "npm run dev", "mutations": "never" },
    { "name": "staging", "baseUrl": "https://staging.example.com", "mutations": "never" }
  ],
  "viewport": { "width": 1440, "height": 900, "deviceScaleFactor": 1.5 },
  "settleMs": 1500,
  "hideSelectors": ["nextjs-portal"],
  "readOnlyRequests": ["POST /api/search"],
  "roles": { "member": { "auth": { }, "check": { } } },
  "vars": { "project.main": "123" },
  "docs": ["docs/specs"]
}
```

| Field | Notes |
|---|---|
| `projectRoot` | Relative to the config file. Code references in notes are resolved against it. |
| `environments` | Tried in order; the first address that answers is used. `start` is printed when an address does not answer. Put local first. |
| `environments[].mutations` | `"never"` (default) or `"local-only"`. See below. |
| `viewport` | Screenshot size. Keep it equal to `meta.viewport` in flow.json. |
| `settleMs` | Wait after each page load before acting. |
| `hideSelectors` | Elements hidden in every screenshot, such as a dev overlay. |
| `readOnlyRequests` | `"METHOD /path"` patterns (`*` allowed) for requests that only read although they are not GET, such as a search sent by POST. |
| `roles` | One entry per kind of user, including the signed-out one. |
| `vars` | Sample-data ids. `{name}` in a shot plan is replaced by the value. |
| `docs` | Where specs and product documents are, for the reading step. |

## Roles and signing in

Capture tries, in this order, per role: a saved session, the test account in the config, and nothing else. When both fail it says how to sign in by hand once.

```json
"visitor": { "auth": { "type": "none" } }
```

```json
"member": {
  "auth": {
    "type": "form",
    "url": "/login",
    "fields": [
      { "field": { "label": "Email" }, "value": "$FLOW_AUDIT_MEMBER_EMAIL" },
      { "field": { "label": "Password" }, "value": "$FLOW_AUDIT_MEMBER_PASSWORD" }
    ],
    "submit": { "role": "button", "name": "Sign in" }
  },
  "check": { "url": "/dashboard", "notUrl": "/login" }
}
```

```json
"member": {
  "auth": {
    "type": "request",
    "url": "/api/auth/sign-in/email",
    "headers": { "Origin": "{baseUrl}" },
    "json": { "email": "$FLOW_AUDIT_MEMBER_EMAIL", "password": "$FLOW_AUDIT_MEMBER_PASSWORD" }
  },
  "check": { "url": "/dashboard", "notUrl": "/sign-in" }
}
```

```json
"owner": { "auth": { "type": "manual" }, "check": { "url": "/dashboard", "notUrl": "/login" } }
```

- `"$NAME"` is read from the environment, then from `.env.local`. A literal password in the config is refused.
- `check` is how capture knows the role is signed in: it opens `url` and fails when the address ends up containing `notUrl`, or when the `visible` locator is not on the page. Give every signed-in role a check.
- `manual` is for accounts with single sign-on, a one-time code, or no test account. The user runs `node scripts/capture.mjs login <role> --config <config>` once; a browser window opens, they sign in, and the session is saved on their machine. Ask them to run it; you cannot sign in for them.
- Sessions are saved for `form` and `request` too, so later runs skip the sign-in.

## Changing data

By default the capture browser stops every request that is not a read (anything other than GET, HEAD, OPTIONS, plus `readOnlyRequests`). The screen may then show the app's own error state; the blocked requests are listed in the capture report. Signing in is exempt: the block starts after the role is signed in.

Frameworks that send reads and writes to the same address (Next.js server actions, GraphQL, tRPC batches) cannot be told apart by address. When a page needs such a request just to load, the capture report lists it as blocked and the picture may be missing data. Read what the request does, and only if it reads, add its path to `readOnlyRequests`. That lets every request to that path through, so from then on the shot plan is the only guard: it must not click anything that saves, sends or deletes.

A shot may change data only when all three hold: the shot has `"mutates": true`, the environment has `"mutations": "local-only"`, and its address is localhost. Set `local-only` only after the user says the local database can be re-seeded. Staging and production are never changed.
