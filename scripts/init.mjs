// Prepares a project for flow audits: a .flow-audit/ folder that git ignores,
// with a config to fill in and a folder for the first review.
// Usage: node init.mjs <projectRoot> [reviewSlug]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [projectRoot, slug] = process.argv.slice(2);
if (!projectRoot) {
	console.error("Usage: node init.mjs <projectRoot> [reviewSlug]");
	process.exit(2);
}
const home = path.join(path.resolve(projectRoot), ".flow-audit");
const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets");
fs.mkdirSync(home, { recursive: true });

/* Everything in here stays out of git, including this file: screenshots and sessions are local. */
const ignore = path.join(home, ".gitignore");
if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");

const config = path.join(home, "config.json");
if (fs.existsSync(config)) console.log(`kept  ${config}`);
else {
	fs.copyFileSync(path.join(assets, "config.example.json"), config);
	console.log(`new   ${config}  <- fill this in (references/project-config.md)`);
}
const env = path.join(home, ".env.local");
if (!fs.existsSync(env)) {
	fs.writeFileSync(env, "# Test-account credentials, referenced from config.json as \"$NAME\". Never committed.\n");
	console.log(`new   ${env}`);
}
if (slug) {
	const review = path.join(home, "reviews", slug);
	fs.mkdirSync(path.join(review, "shots"), { recursive: true });
	console.log(`ready ${review}`);
}
