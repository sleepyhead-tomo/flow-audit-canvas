import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Finds Playwright in the project under review first, then next to the skill. Returns null when neither has it. */
export function loadPlaywright(projectRoot) {
	const roots = [projectRoot, process.cwd(), skillRoot].filter(Boolean);
	for (const root of roots) {
		const require = createRequire(path.join(root, "package.json"));
		for (const name of ["@playwright/test", "playwright", "playwright-core"]) {
			try {
				const mod = require(name);
				if (mod.chromium) return mod;
			} catch {}
		}
	}
	return null;
}

export const PLAYWRIGHT_HELP = `Playwright was not found in the project or next to the skill. Install it once with:\n  npm install --prefix "${skillRoot}"`;

/** Installed Chrome first (no download needed), then Playwright's own Chromium. */
export async function launch(playwright, { headless = true } = {}) {
	try {
		return await playwright.chromium.launch({ channel: "chrome", headless });
	} catch {
		return await playwright.chromium.launch({ headless });
	}
}
