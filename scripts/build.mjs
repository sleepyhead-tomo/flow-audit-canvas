// Validates a review, builds its canvas from the fixed template, then measures the result.
// Usage: node build.mjs <reviewDir> [--standalone] [--project <projectRoot>] [--out <file>]
//                       [--max-width 1440] [--quality 0.72]
// Without --standalone the canvas reads images from shots/ next to it (quick preview).
// With --standalone every image is shrunk and embedded, giving one file that can be sent.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLAYWRIGHT_HELP, launch, loadPlaywright } from "./lib/browser.mjs";
import { findShot, printIssues, readJson, usedShots, validateFlow } from "./lib/flow.mjs";
import { checkLayout } from "./lib/layout.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const valued = new Set(["--project", "--out", "--max-width", "--quality"]);
const dir = args.find((a, i) => !a.startsWith("--") && !valued.has(args[i - 1]));
if (!dir) {
	console.error("Usage: node build.mjs <reviewDir> [--standalone] [--project <projectRoot>] [--out <file>]");
	process.exit(2);
}
const standalone = flag("--standalone");
const projectRoot = opt("--project") ? path.resolve(opt("--project")) : undefined;
const maxWidth = Number(opt("--max-width", 1440));
const quality = Number(opt("--quality", 0.72));

let flow;
try {
	flow = readJson(path.join(dir, "flow.json"));
} catch (e) {
	console.error(`ERROR [json] flow.json: ${e.message}`);
	process.exit(1);
}
const result = validateFlow(flow, { dir, projectRoot });
printIssues(result);
if (result.errors.length) {
	console.log(`Not built: ${result.errors.length} error(s) in flow.json.`);
	process.exit(1);
}
if (!projectRoot) console.log("note  code and doc references were not resolved: pass --project <projectRoot>.");

const playwright = loadPlaywright(projectRoot);
const browser = playwright ? await launch(playwright) : null;
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/** Re-encodes one image as WebP inside the browser, so no image tool has to be installed. */
async function shrink(page, file) {
	const ext = path.extname(file).slice(1).toLowerCase();
	const original = fs.readFileSync(file);
	const asIs = `data:${MIME[ext]};base64,${original.toString("base64")}`;
	if (!page) return asIs;
	const webp = await page.evaluate(
		async ({ src, maxWidth, quality }) => {
			const bmp = await createImageBitmap(await (await fetch(src)).blob());
			const scale = Math.min(1, maxWidth / bmp.width);
			const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
			const ctx = canvas.getContext("2d");
			ctx.imageSmoothingQuality = "high";
			ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
			const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/webp", quality })).arrayBuffer());
			let s = "";
			for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
			return btoa(s);
		},
		{ src: asIs, maxWidth, quality },
	);
	return webp.length < original.length * 1.34 ? `data:image/webp;base64,${webp}` : asIs;
}

const images = {};
const names = [...usedShots(flow)].sort();
if (standalone) {
	const page = browser ? await browser.newPage() : null;
	if (!page) console.log(`warn  [images-not-shrunk] ${PLAYWRIGHT_HELP}\n      Images are embedded at full size.`);
	for (const name of names) images[name] = await shrink(page, findShot(dir, name));
	if (page) await page.close();
} else for (const name of names) images[name] = `shots/${encodeURIComponent(path.basename(findShot(dir, name)))}`;

const here = path.dirname(fileURLToPath(import.meta.url));
const template = fs.readFileSync(path.join(here, "../assets/canvas.html"), "utf8");
const LINE_BREAKS = new RegExp("[" + String.fromCharCode(0x2028, 0x2029) + "]", "g");
const inline = (v) => JSON.stringify(v).replace(/</g, "\\u003c").replace(LINE_BREAKS, (c) => "\\u" + c.charCodeAt(0).toString(16));
const html = template.replace("/*__FLOW__*/null", () => inline(flow)).replace("/*__IMG__*/{}", () => inline(images));
if (html === template) throw new Error("The template has no data slots: assets/canvas.html was changed.");

const slug = String(flow.meta.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "flow";
const out = path.resolve(opt("--out", path.join(dir, standalone ? `${slug}-flow-canvas.html` : "canvas.html")));
fs.writeFileSync(out, html);

let layout = [];
if (browser) {
	layout = await checkLayout(browser, out, { standalone });
	await browser.close();
	printIssues({ errors: layout, warnings: [] });
} else console.log(`warn  [layout-not-checked] ${PLAYWRIGHT_HELP}\n      Overlaps and broken images were not measured.`);

const mb = (fs.statSync(out).size / 1e6).toFixed(1);
console.log(`${layout.length ? "Built with layout errors" : "Built"}: ${out} (${mb} MB, ${names.length} image(s)${standalone ? ", embedded" : ""}), ${result.warnings.length} warning(s)`);
process.exit(layout.length ? 1 : 0);
