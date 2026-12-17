// Takes the screenshots a review needs, from a shot plan and a per-project config.
//
//   node capture.mjs check --config <config.json> [--env <name>]
//   node capture.mjs shots <reviewDir> --config <config.json> [--only a,b] [--env <name>]
//   node capture.mjs login <role> --config <config.json> [--env <name>]
//
// Nothing here knows about a particular app. See references/capture.md.
import fs from "node:fs";
import path from "node:path";
import { PLAYWRIGHT_HELP, launch, loadPlaywright } from "./lib/browser.mjs";
import { readJson } from "./lib/flow.mjs";

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const [command, target] = args;
const configFile = opt("--config");
if (!["check", "shots", "login"].includes(command) || !configFile) {
	console.error("Usage:\n  node capture.mjs check --config <config.json>\n  node capture.mjs shots <reviewDir> --config <config.json> [--only a,b] [--env <name>]\n  node capture.mjs login <role> --config <config.json>");
	process.exit(2);
}
const fail = (message) => {
	console.error(`ERROR ${message}`);
	process.exit(1);
};

const configDir = path.dirname(path.resolve(configFile));
const cfg = readJson(configFile);
const projectRoot = path.resolve(configDir, cfg.projectRoot || "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- secrets: referenced as "$NAME", read from the environment or .env.local next to the config ---------- */
const secrets = { ...process.env };
const envFile = path.join(configDir, ".env.local");
if (fs.existsSync(envFile))
	for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
		const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
		if (m && !(m[1] in process.env)) secrets[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
	}
(function refuseLiteralSecrets(node, trail) {
	if (!node || typeof node !== "object") return;
	if (node.field && typeof node.value === "string" && /pass|secret|token/i.test(JSON.stringify(node.field)) && !/^\$[A-Za-z_]/.test(node.value))
		fail(`${trail}.value holds a literal password. Put it in ${envFile} as NAME=value and write "$NAME" in the config.`);
	for (const [k, v] of Object.entries(node)) {
		if (typeof v === "string" && /pass|secret|token|api.?key/i.test(k) && !/^\$[A-Za-z_]/.test(v))
			fail(`${trail}.${k} holds a literal value. Put it in ${envFile} as NAME=value and write "$NAME" in the config.`);
		refuseLiteralSecrets(v, `${trail}.${k}`);
	}
})(cfg.roles, "roles");

const deep = (v, f) => (typeof v === "string" ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v);
const withSecrets = (v, baseUrl) =>
	deep(v, (s) => {
		const m = /^\$([A-Za-z_][A-Za-z0-9_]*)$/.exec(s);
		if (!m) return s.replaceAll("{baseUrl}", baseUrl);
		if (secrets[m[1]] == null) throw new Error(`${m[1]} is not set. Add it to ${envFile} or the environment.`);
		return secrets[m[1]];
	});
const withVars = (v) =>
	deep(v, (s) =>
		s.replace(/\{([A-Za-z0-9_.-]+)\}/g, (all, name) => {
			if (cfg.vars && name in cfg.vars) return String(cfg.vars[name]);
			throw new Error(`{${name}} is not in the config's vars.`);
		}),
	);

/* ---------- environment: the first one that answers ---------- */
async function pickEnvironment() {
	const wanted = opt("--env");
	const list = (cfg.environments || []).filter((e) => !wanted || e.name === wanted);
	if (!list.length) fail(wanted ? `No environment named "${wanted}" in the config.` : "The config lists no environments.");
	for (const env of list) {
		try {
			await fetch(env.baseUrl, { redirect: "manual", signal: AbortSignal.timeout(6000) });
			return env;
		} catch {
			console.log(`skip  ${env.name} (${env.baseUrl}) does not answer${env.start ? `. Start it with: ${env.start}` : ""}`);
		}
	}
	fail("No environment answers. Start the app, or add a reachable environment to the config.");
}

const playwright = loadPlaywright(projectRoot);
if (!playwright) fail(PLAYWRIGHT_HELP);
const env = await pickEnvironment();
const baseUrl = env.baseUrl.replace(/\/$/, "");
const abs = (u) => (/^https?:/.test(u) ? u : baseUrl + (u.startsWith("/") ? u : `/${u}`));
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseUrl).hostname);
const view = { width: 1440, height: 900, deviceScaleFactor: 1.5, ...(cfg.viewport || {}) };
const contextOptions = { viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.deviceScaleFactor };
const sessionFile = (role) => path.join(configDir, "sessions", `${env.name}-${role}.json`);
console.log(`env   ${env.name} ${baseUrl}`);

/* ---------- locators and actions ---------- */
const rx = (v) => {
	const m = typeof v === "string" ? /^\/(.+)\/([a-z]*)$/.exec(v) : null;
	return m ? new RegExp(m[1], m[2]) : v;
};
function locate(page, spec) {
	let l;
	if (typeof spec === "string") l = page.locator(spec);
	else if (spec.role) l = page.getByRole(spec.role, { name: rx(spec.name), exact: spec.exact });
	else if (spec.text != null) l = page.getByText(rx(spec.text), { exact: spec.exact });
	else if (spec.label != null) l = page.getByLabel(rx(spec.label), { exact: spec.exact });
	else if (spec.placeholder != null) l = page.getByPlaceholder(rx(spec.placeholder), { exact: spec.exact });
	else if (spec.testId != null) l = page.getByTestId(spec.testId);
	else if (spec.css) l = page.locator(spec.css);
	else throw new Error(`Unknown locator ${JSON.stringify(spec)}`);
	if (spec.hasText != null) l = l.filter({ hasText: rx(spec.hasText) });
	return spec.nth === "last" ? l.last() : l.nth(spec.nth || 0);
}
async function act(page, actions = []) {
	for (const a of actions) {
		try {
			if (a.click) await locate(page, a.click).click({ timeout: 8000 });
			else if (a.hover) await locate(page, a.hover).hover({ force: true, timeout: 8000 });
			else if (a.fill) await locate(page, a.fill).fill(a.value ?? "", { timeout: 8000 });
			else if (a.type != null) await page.keyboard.type(a.type);
			else if (a.press) await page.keyboard.press(a.press);
			else if (a.selectText) await locate(page, a.selectText).click({ clickCount: 3, timeout: 8000 });
			else if (a.scrollTo) await locate(page, a.scrollTo).scrollIntoViewIfNeeded({ timeout: 8000 });
			else if (a.waitFor) await locate(page, a.waitFor).waitFor({ state: "visible", timeout: a.timeout ?? 8000 });
			else if (a.goto) await page.goto(abs(a.goto), { waitUntil: "load" });
			else if (a.wait == null) throw new Error(`Unknown action ${JSON.stringify(a)}`);
			await page.waitForTimeout(a.wait ?? 400);
		} catch (e) {
			if (!a.optional) throw e;
		}
	}
}
async function clipOf(page, c) {
	if (!c) return undefined;
	if (!c.around) return { x: c.x, y: c.y, width: c.width, height: c.height };
	const l = locate(page, c.around);
	await l.scrollIntoViewIfNeeded({ timeout: 8000 });
	await page.waitForTimeout(250);
	const b = await l.boundingBox();
	if (!b) throw new Error("clip.around matches nothing visible");
	const pad = c.pad ?? 28;
	const width = Math.min(view.width, Math.max(c.minWidth ?? 760, b.width + pad * 2));
	const height = Math.min(view.height, c.maxHeight ?? 620, Math.max(c.minHeight ?? 240, b.height + pad * 2));
	return { x: Math.max(0, Math.min(view.width - width, b.x + b.width / 2 - width / 2)), y: Math.max(0, Math.min(view.height - height, b.y - pad)), width, height };
}

/* ---------- signing in ---------- */
async function signedIn(ctx, role) {
	const check = role.check;
	if (!check) return true;
	const page = await ctx.newPage();
	try {
		await page.goto(abs(check.url || "/"), { waitUntil: "load", timeout: 30000 });
		await page.waitForTimeout(800);
		if (check.notUrl && page.url().includes(check.notUrl)) return false;
		if (check.visible && !(await locate(page, check.visible).isVisible())) return false;
		return true;
	} catch {
		return false;
	} finally {
		await page.close();
	}
}
/** Order: a saved session, then the test account from the config. A manual sign-in is saved by `login`. */
async function contextFor(browser, roleName) {
	const role = cfg.roles?.[roleName];
	if (!role) throw new Error(`Role "${roleName}" is not in the config.`);
	const auth = role.auth || { type: "none" };
	if (auth.type === "none") return browser.newContext(contextOptions);
	const saved = sessionFile(roleName);
	if (fs.existsSync(saved)) {
		const ctx = await browser.newContext({ ...contextOptions, storageState: saved });
		if (await signedIn(ctx, role)) return ctx;
		await ctx.close();
	}
	const loginHint = `Sign in by hand once with: node capture.mjs login ${roleName} --config "${configFile}"`;
	if (auth.type === "manual") throw new Error(`No valid saved session for "${roleName}". ${loginHint}`);
	const ctx = await browser.newContext(contextOptions);
	try {
		if (auth.type === "request") {
			const a = withSecrets(auth, baseUrl);
			const res = await ctx.request.fetch(abs(a.url), { method: a.method || "POST", headers: a.headers, ...(a.form ? { form: a.form } : { data: a.json }) });
			if (!res.ok()) throw new Error(`the sign-in request answered ${res.status()}`);
		} else if (auth.type === "form") {
			const a = withSecrets(auth, baseUrl);
			const page = await ctx.newPage();
			await page.goto(abs(a.url), { waitUntil: "load", timeout: 30000 });
			for (const f of a.fields || []) await locate(page, f.field).fill(f.value, { timeout: 8000 });
			await locate(page, a.submit).click({ timeout: 8000 });
			await page.waitForLoadState("load").catch(() => {});
			await page.waitForTimeout(a.wait ?? 1500);
			await page.close();
		} else throw new Error(`unknown auth type "${auth.type}"`);
		if (!(await signedIn(ctx, role))) throw new Error("the sign-in went through but the signed-in check failed");
		fs.mkdirSync(path.dirname(saved), { recursive: true });
		await ctx.storageState({ path: saved });
		return ctx;
	} catch (e) {
		await ctx.close();
		throw new Error(`Could not sign in as "${roleName}": ${e.message}. ${loginHint}`);
	}
}

/* ---------- commands ---------- */
if (command === "login") {
	const role = cfg.roles?.[target];
	if (!role) fail(`Role "${target}" is not in the config.`);
	const browser = await launch(playwright, { headless: false });
	const ctx = await browser.newContext({ viewport: null });
	const page = await ctx.newPage();
	await page.goto(abs(role.auth?.url && role.auth.type === "form" ? role.auth.url : role.check?.url || "/"));
	const notUrl = role.check?.notUrl;
	console.log(notUrl ? "Sign in in the window that opened. It closes by itself once you are signed in (5 minutes at most)." : "Sign in in the window that opened, then close the window.");
	let closed = false;
	page.on("close", () => (closed = true));
	const until = Date.now() + 5 * 60 * 1000;
	let ok = false;
	while (Date.now() < until && !closed) {
		await sleep(1500);
		if (notUrl && !closed && page.url().startsWith(baseUrl) && !page.url().includes(notUrl)) {
			await sleep(1500);
			ok = true;
			break;
		}
	}
	if (!notUrl && closed) ok = true;
	if (ok) {
		fs.mkdirSync(path.dirname(sessionFile(target)), { recursive: true });
		await ctx.storageState({ path: sessionFile(target) });
		console.log(`ok    session saved for "${target}" on ${env.name}. It stays on this machine.`);
	} else console.log("FAIL  no session saved: the window was closed or the time ran out before sign-in.");
	await browser.close();
	process.exit(ok ? 0 : 1);
}

const browser = await launch(playwright);

if (command === "check") {
	let bad = 0;
	for (const name of Object.keys(cfg.roles || {})) {
		try {
			const ctx = await contextFor(browser, name);
			await ctx.close();
			console.log(`ok    ${name}`);
		} catch (e) {
			bad++;
			console.log(`FAIL  ${name}: ${e.message}`);
		}
	}
	await browser.close();
	process.exit(bad ? 1 : 0);
}

/* shots */
const reviewDir = target;
const planFile = path.join(reviewDir, "shots.json");
if (!fs.existsSync(planFile)) fail(`No shots.json in ${reviewDir}`);
const only = opt("--only")?.split(",");
const plan = (readJson(planFile).shots || []).filter((s) => !only || only.includes(s.name));
const reportFile = path.join(reviewDir, "capture-report.json");
const report = only && fs.existsSync(reportFile) ? readJson(reportFile) : { shots: {} };
Object.assign(report, { environment: env.name, baseUrl, capturedAt: new Date().toISOString(), viewport: view });
fs.mkdirSync(path.join(reviewDir, "shots"), { recursive: true });

const readOnly = (cfg.readOnlyRequests || []).map((p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`));
const contexts = new Map();
const state = { blocked: [], allowWrites: false };
async function roleContext(name) {
	if (!contexts.has(name)) {
		const pending = contextFor(browser, name).then(async (ctx) => {
			/* Requests that change data are stopped at the browser unless the config and the shot both allow them. */
			await ctx.route("**/*", (route) => {
				const req = route.request();
				if (["GET", "HEAD", "OPTIONS"].includes(req.method())) return route.continue();
				const u = new URL(req.url());
				const key = `${req.method()} ${u.pathname}`;
				if (state.allowWrites || readOnly.some((p) => p.test(key))) return route.continue();
				if (u.origin === new URL(baseUrl).origin) state.blocked.push(key);
				return route.abort("blockedbyclient");
			});
			return ctx;
		});
		pending.catch(() => {});
		contexts.set(name, pending);
	}
	return contexts.get(name);
}

let failed = 0;
for (const raw of plan) {
	const entry = { ok: false, role: raw.as, simulated: Boolean(raw.mock?.length) };
	let page;
	try {
		const shot = withVars(raw);
		if (!shot.name || !shot.url || !shot.as) throw new Error('a shot needs "name", "as" (a role) and "url"');
		entry.url = shot.url;
		if (shot.mutates && !(env.mutations === "local-only" && isLocal)) throw new Error(`this shot changes data, and the "${env.name}" environment does not allow that (mutations must be "local-only" on a localhost address)`);
		const ctx = await roleContext(shot.as);
		state.blocked = [];
		state.allowWrites = Boolean(shot.mutates);
		page = await ctx.newPage();
		for (const m of shot.mock || [])
			await page.route(m.match, async (route) => {
				if (m.method && route.request().method() !== m.method) return route.fallback();
				if (m.delayMs) await sleep(m.delayMs);
				if (m.abort) return route.abort("failed");
				return route.fulfill({ status: m.status ?? 200, contentType: m.contentType ?? (m.json !== undefined ? "application/json" : "text/plain"), body: m.json !== undefined ? JSON.stringify(m.json) : (m.body ?? "") });
			});
		await page.goto(abs(shot.url), { waitUntil: "load", timeout: 30000 });
		if (cfg.hideSelectors?.length) await page.addStyleTag({ content: `${cfg.hideSelectors.join(",")}{display:none!important}` });
		await page.waitForTimeout(shot.settleMs ?? cfg.settleMs ?? 1500);
		const notUrl = cfg.roles[shot.as].check?.notUrl;
		if (notUrl && page.url().includes(notUrl) && !shot.url.includes(notUrl)) throw new Error(`the app sent this role to ${notUrl}: the session is not valid for this page`);
		await act(page, shot.actions);
		await page.waitForTimeout(600);
		if (shot.expect) await locate(page, shot.expect).waitFor({ state: "visible", timeout: 6000 }).catch(() => { throw new Error(`expected ${JSON.stringify(shot.expect)} to be visible before the screenshot, and it was not`); });
		await page.screenshot({ path: path.join(reviewDir, "shots", `${shot.name}.png`), clip: shot.fullPage ? undefined : await clipOf(page, shot.clip), fullPage: Boolean(shot.fullPage) });
		entry.ok = true;
		entry.finalUrl = page.url().replace(baseUrl, "");
		if (state.blocked.length) entry.blocked = [...new Set(state.blocked)];
		console.log(`ok    ${shot.name}${entry.simulated ? " (simulated)" : ""}${entry.blocked ? ` · blocked: ${entry.blocked.join(", ")}` : ""}`);
	} catch (e) {
		failed++;
		entry.error = String(e.message || e).split("\n")[0].slice(0, 300);
		const stale = path.join(reviewDir, "shots", `${raw.name}.png`);
		if (raw.name && fs.existsSync(stale)) fs.rmSync(stale);
		console.log(`FAIL  ${raw.name}: ${entry.error}`);
	} finally {
		if (page) await page.close().catch(() => {});
	}
	if (raw.name) report.shots[raw.name] = entry;
}
fs.writeFileSync(reportFile, `${JSON.stringify(report, null, "\t")}\n`);
await browser.close();
console.log(`${plan.length - failed} of ${plan.length} shot(s) captured on ${env.name}. Report: ${reportFile}`);
process.exit(failed ? 1 : 0);
