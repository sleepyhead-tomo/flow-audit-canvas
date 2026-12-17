import fs from "node:fs";
import path from "node:path";

export const NOTE_TYPES = ["edge", "flaw", "bottleneck"];
export const SEVERITIES = ["high", "medium", "low"];
export const SOURCES = ["seen", "code", "doc", "simulated", "untested"];
export const CHECKS = ["empty", "error", "permission", "limit", "stale", "concurrent"];
export const CHECK_STATES = ["found", "clear", "na", "untested"];
export const NO_SHOT = ["no-screen", "capture-failed", "third-party", "would-change-data"];
export const COLORS = ["blue", "purple", "teal", "orange", "gray", "slate", "pink", "green"];
export const IMG_EXT = ["png", "jpg", "jpeg", "webp"];

export function readJson(file) {
	return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function findShot(dir, name) {
	for (const ext of IMG_EXT) {
		const p = path.join(dir, "shots", `${name}.${ext}`);
		if (fs.existsSync(p)) return p;
	}
	return null;
}

/** Every step of a flow, main line and branches, with a readable location. */
export function* allSteps(flow) {
	for (const [gi, goal] of (flow.goals || []).entries()) {
		for (const [si, step] of (goal.steps || []).entries())
			yield { goal, gi, step, branch: null, where: `goal ${gi + 1} "${goal.title}" › step ${si + 1} "${step.title}"` };
		for (const [bi, branch] of (goal.branches || []).entries())
			for (const [si, step] of (branch.steps || []).entries())
				yield { goal, gi, step, branch, where: `goal ${gi + 1} "${goal.title}" › branch ${bi + 1} › step ${si + 1} "${step.title}"` };
	}
}

export function usedShots(flow) {
	const used = new Set();
	for (const { step } of allSteps(flow)) {
		if (step.shot) used.add(step.shot);
		for (const n of step.notes || []) if (n.shot) used.add(n.shot);
	}
	return used;
}

const asList = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const isText = (v) => typeof v === "string" && v.trim().length > 0;

/**
 * Checks a flow against the rules a canvas must meet before it is sent.
 * dir: the review folder (holds shots/ and capture-report.json).
 * projectRoot: when given, code and doc references are resolved against it.
 */
export function validateFlow(flow, { dir, projectRoot } = {}) {
	const errors = [];
	const warnings = [];
	const err = (code, where, message) => errors.push({ code, where, message });
	const warn = (code, where, message) => warnings.push({ code, where, message });

	if (!flow || typeof flow !== "object") {
		err("shape", "flow.json", "The file is not a JSON object.");
		return { errors, warnings };
	}
	const meta = flow.meta || {};
	if (!isText(meta.title)) err("meta-title", "meta", "meta.title is required.");
	if (meta.lang && !["en", "id"].includes(meta.lang)) err("meta-lang", "meta", `meta.lang must be "en" or "id", got "${meta.lang}".`);
	if (!isText(meta.sources)) err("meta-sources", "meta", "meta.sources is required: say when and where the screens were captured, as which account, and what was not run.");

	const actorIds = new Set();
	for (const a of flow.actors || []) {
		if (!isText(a.id) || !isText(a.label)) err("actor-shape", "actors", "Each actor needs an id and a label.");
		if (actorIds.has(a.id)) err("actor-duplicate", "actors", `Actor id "${a.id}" is used twice.`);
		actorIds.add(a.id);
		if (a.color && !COLORS.includes(a.color)) err("actor-color", `actor "${a.id}"`, `color must be one of ${COLORS.join(", ")}.`);
	}
	if (!actorIds.size) err("actors-empty", "actors", "List at least one actor.");
	if (!Array.isArray(flow.goals) || !flow.goals.length) err("goals-empty", "goals", "The flow has no goals.");

	let report = null;
	if (dir && fs.existsSync(path.join(dir, "capture-report.json"))) {
		try {
			report = readJson(path.join(dir, "capture-report.json"));
		} catch {
			warn("report-unreadable", "capture-report.json", "The capture report could not be read, so simulated shots were not cross-checked.");
		}
	}
	const simulated = (name) => Boolean(report?.shots?.[name]?.simulated);

	const stepIds = new Set();
	for (const [gi, goal] of (flow.goals || []).entries()) {
		const gw = `goal ${gi + 1} "${goal.title || ""}"`;
		if (!isText(goal.title)) err("goal-title", gw, "A goal needs a title.");
		if (!isText(goal.outcome)) err("goal-outcome", gw, "A goal needs an outcome: what is true for the user when the goal is reached.");
		if (!Array.isArray(goal.steps) || !goal.steps.length) err("goal-empty", gw, "A goal needs at least one step.");
		const mainIds = new Set((goal.steps || []).map((s) => s.id));
		for (const [bi, b] of (goal.branches || []).entries()) {
			const bw = `${gw} › branch ${bi + 1}`;
			if (!mainIds.has(b.from)) err("branch-from", bw, `"from" must be the id of a main step of this goal, got "${b.from}".`);
			if (b.rejoin && !mainIds.has(b.rejoin)) err("branch-rejoin", bw, `"rejoin" must be the id of a main step of this goal, got "${b.rejoin}".`);
			if (!Array.isArray(b.steps) || !b.steps.length) err("branch-empty", bw, "A branch needs at least one step.");
			if (b.branches) err("branch-nested", bw, "Branches cannot be nested. Start the second branch from a main step.");
		}
	}

	let checksTotal = 0;
	let checksUntested = 0;
	for (const { step, where } of allSteps(flow)) {
		if (!isText(step.id)) err("step-id", where, "A step needs an id.");
		else if (stepIds.has(step.id)) err("step-duplicate", where, `Step id "${step.id}" is used twice. Ids are unique across the whole flow.`);
		stepIds.add(step.id);
		if (!isText(step.title)) err("step-title", where, "A step needs a title.");
		if (!actorIds.has(step.actor)) err("step-actor", where, `actor "${step.actor}" is not in the actors list.`);

		if (step.shot && step.noShot) err("step-shot-both", where, "Give either shot or noShot, not both.");
		else if (step.shot) {
			if (dir && !findShot(dir, step.shot)) err("shot-missing", where, `Screenshot "${step.shot}" is not in shots/. Capture it, or set noShot to "capture-failed".`);
		} else if (!NO_SHOT.includes(step.noShot)) err("step-shot-none", where, `A step without a shot needs noShot: one of ${NO_SHOT.join(", ")}.`);

		if (!step.checks || typeof step.checks !== "object") err("checks-missing", where, `checks is required with all six keys: ${CHECKS.join(", ")}.`);
		else
			for (const c of CHECKS) {
				const v = step.checks[c];
				checksTotal++;
				if (!CHECK_STATES.includes(v)) err("check-state", where, `checks.${c} must be one of ${CHECK_STATES.join(", ")}, got "${v}".`);
				if (v === "untested") checksUntested++;
				if (v === "found" && !(step.notes || []).some((n) => n.check === c)) err("check-found-no-note", where, `checks.${c} is "found" but no note on this step has check: "${c}".`);
			}

		for (const [ni, n] of (step.notes || []).entries()) {
			const nw = `${where} › note ${ni + 1}`;
			if (!isText(n.text)) err("note-text", nw, "A note needs text.");
			else if (n.text.length > 420) warn("note-long", nw, `The note is ${n.text.length} characters. Split it or cut it below 420 so it stays readable on the canvas.`);
			if (!NOTE_TYPES.includes(n.type)) err("note-type", nw, `type must be one of ${NOTE_TYPES.join(", ")}, got "${n.type}".`);
			if (n.type === "flaw" && !SEVERITIES.includes(n.severity)) err("flaw-severity", nw, `A flaw needs severity: one of ${SEVERITIES.join(", ")}.`);
			if (n.type !== "flaw" && n.severity) err("severity-not-flaw", nw, "Only flaws carry a severity.");
			if (n.check && !CHECKS.includes(n.check)) err("note-check", nw, `check must be one of ${CHECKS.join(", ")}, got "${n.check}".`);
			if (n.check && step.checks && step.checks[n.check] !== "found") err("note-check-state", nw, `This note has check: "${n.check}", so checks.${n.check} on the step must be "found".`);

			if (!SOURCES.includes(n.source)) err("note-source", nw, `source is required: one of ${SOURCES.join(", ")}.`);
			const refList = asList(n.ref);
			if (n.source === "code") {
				if (!refList.length) err("code-ref", nw, 'A note read from code needs ref: "path/to/file.ext:line".');
				for (const r of refList) {
					const m = /^(.+?):(\d+)(?:-(\d+))?$/.exec(String(r));
					if (!m) err("code-ref-format", nw, `ref "${r}" must be "path:line" or "path:line-line".`);
					else if (projectRoot) {
						const file = path.resolve(projectRoot, m[1]);
						if (!fs.existsSync(file)) err("code-ref-file", nw, `ref file "${m[1]}" does not exist under the project root.`);
						else {
							const lines = fs.readFileSync(file, "utf8").split("\n").length;
							if (Number(m[3] || m[2]) > lines) err("code-ref-line", nw, `ref "${r}" points past the end of the file (${lines} lines).`);
						}
					}
				}
			}
			if (n.source === "doc") {
				if (!refList.length) err("doc-ref", nw, "A note read from a document needs ref: the document path or address.");
				for (const r of refList) {
					const p = String(r).replace(/[#:].*$/, "");
					if (projectRoot && !/^https?:/.test(String(r)) && !fs.existsSync(path.resolve(projectRoot, p))) err("doc-ref-file", nw, `ref document "${p}" does not exist under the project root.`);
				}
			}
			if (n.source === "seen" && !n.shot && !step.shot) err("seen-no-shot", nw, 'A note marked "seen" must point at a screenshot: give the note a shot, or the step one. Otherwise the source is "code", "doc" or "untested".');
			if (n.source === "simulated" && !n.shot) err("simulated-no-shot", nw, 'A note marked "simulated" needs the shot that was captured with a faked response.');
			if (n.shot) {
				if (dir && !findShot(dir, n.shot)) err("shot-missing", nw, `Screenshot "${n.shot}" is not in shots/.`);
				if (report && simulated(n.shot) && n.source !== "simulated") err("simulated-mislabelled", nw, `Shot "${n.shot}" was captured with a faked response, so the note's source must be "simulated".`);
				if (report && n.source === "simulated" && !simulated(n.shot)) err("simulated-not-mocked", nw, `source is "simulated" but shot "${n.shot}" was captured without a faked response.`);
			}
			if (n.type === "flaw" && n.severity === "high") {
				if (n.verified?.verdict !== "confirmed" || !isText(n.verified?.by)) err("high-unverified", nw, 'A high-severity flaw must be re-checked by a second reviewer: verified: {"verdict": "confirmed", "by": "..."}. If the reviewer did not confirm it, lower the severity or remove the note.');
			}
		}
	}

	if (dir && fs.existsSync(path.join(dir, "shots"))) {
		const used = usedShots(flow);
		for (const f of fs.readdirSync(path.join(dir, "shots"))) {
			const ext = path.extname(f).slice(1).toLowerCase();
			if (IMG_EXT.includes(ext) && !used.has(path.basename(f, path.extname(f)))) warn("shot-unused", `shots/${f}`, "This screenshot is not used by any step or note.");
		}
	}
	const highlighted = [...allSteps(flow)].flatMap(({ step }) => step.notes || []).filter((n) => n.highlight).length;
	if (highlighted > 8) warn("highlight-many", "notes", `${highlighted} notes are highlighted. The front page is for the few findings a reader must not miss.`);
	if (checksTotal && checksUntested / checksTotal > 0.5) warn("checks-mostly-untested", "checks", `${checksUntested} of ${checksTotal} checks are "untested". The canvas shows this in its summary.`);

	return { errors, warnings };
}

export function printIssues({ errors, warnings }, log = console.log) {
	for (const w of warnings) log(`warn  [${w.code}] ${w.where}: ${w.message}`);
	for (const e of errors) log(`ERROR [${e.code}] ${e.where}: ${e.message}`);
}
