import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readJson, validateFlow } from "../scripts/lib/flow.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "examples/demo/.flow-audit/reviews/invoicing");
const projectRoot = path.join(root, "examples/demo");
const load = () => readJson(path.join(dir, "flow.json"));
const codes = (flow) => validateFlow(flow, { dir, projectRoot }).errors.map((e) => e.code);
const step = (flow, id) => flow.goals.flatMap((g) => [...g.steps, ...(g.branches || []).flatMap((b) => b.steps)]).find((s) => s.id === id);

test("the demo review is valid", () => {
	const { errors, warnings } = validateFlow(load(), { dir, projectRoot });
	assert.deepEqual(errors, []);
	assert.deepEqual(warnings, []);
});

const cases = {
	"a screenshot that is not on disk": [(f) => (step(f, "list").shot = "nope"), "shot-missing"],
	"a step with neither shot nor noShot": [(f) => delete step(f, "list").shot, "step-shot-none"],
	"a note without a source": [(f) => delete step(f, "login").notes[0].source, "note-source"],
	"a code note without file and line": [(f) => (step(f, "login").notes[1].ref = "app/server.mjs"), "code-ref-format"],
	"a code note pointing at a missing file": [(f) => (step(f, "login").notes[1].ref = "app/gone.mjs:3"), "code-ref-file"],
	"a code note pointing past the end of the file": [(f) => (step(f, "login").notes[1].ref = "app/server.mjs:99999"), "code-ref-line"],
	"a high flaw nobody re-checked": [(f) => delete step(f, "new").notes[1].verified, "high-unverified"],
	"a flaw without severity": [(f) => delete step(f, "login").notes[1].severity, "flaw-severity"],
	"a missing checklist": [(f) => delete step(f, "open").checks, "checks-missing"],
	"a checklist key left out": [(f) => delete step(f, "open").checks.stale, "check-state"],
	'"found" with no note behind it': [(f) => (step(f, "open").checks.empty = "found"), "check-found-no-note"],
	"a simulated shot labelled as seen": [(f) => (step(f, "send").notes[1].source = "seen"), "simulated-mislabelled"],
	'"simulated" on a shot that was not faked': [(f) => Object.assign(step(f, "login").notes[0], { source: "simulated" }), "simulated-not-mocked"],
	'"seen" with no screenshot anywhere': [(f) => Object.assign(step(f, "client-reads"), { notes: [{ type: "edge", source: "seen", text: "x" }] }), "seen-no-shot"],
	"a branch from a step that is not on the main line": [(f) => (f.goals[1].branches[0].from = "delete"), "branch-from"],
	"two steps with one id": [(f) => (step(f, "open").id = "list"), "step-duplicate"],
	"an actor that is not listed": [(f) => (step(f, "open").actor = "nobody"), "step-actor"],
	"no statement of sources and limits": [(f) => delete f.meta.sources, "meta-sources"],
};
for (const [name, [breakIt, code]] of Object.entries(cases))
	test(`rejects ${name}`, () => {
		const flow = load();
		breakIt(flow);
		assert.ok(codes(flow).includes(code), `expected ${code}, got ${codes(flow).join(", ") || "no errors"}`);
	});
