// Checks a review's flow.json without building it.
// Usage: node validate.mjs <reviewDir> [--project <projectRoot>]
import fs from "node:fs";
import path from "node:path";
import { printIssues, readJson, validateFlow } from "./lib/flow.mjs";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
const pi = args.indexOf("--project");
const projectRoot = pi >= 0 ? path.resolve(args[pi + 1]) : undefined;
if (!dir) {
	console.error("Usage: node validate.mjs <reviewDir> [--project <projectRoot>]");
	process.exit(2);
}
const file = path.join(dir, "flow.json");
if (!fs.existsSync(file)) {
	console.error(`No flow.json in ${dir}`);
	process.exit(2);
}
let flow;
try {
	flow = readJson(file);
} catch (e) {
	console.error(`ERROR [json] flow.json: ${e.message}`);
	process.exit(1);
}
const result = validateFlow(flow, { dir, projectRoot });
printIssues(result);
if (!projectRoot) console.log("note  code and doc references were not resolved: pass --project <projectRoot> to check that each file and line exists.");
console.log(`${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
process.exit(result.errors.length ? 1 : 0);
