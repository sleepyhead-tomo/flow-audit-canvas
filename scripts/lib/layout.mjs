import { pathToFileURL } from "node:url";

/**
 * Opens a built canvas and measures it: broken images, cards or notes that
 * overlap, text that spills out of its box, wires that run through a card, and
 * (for a standalone file) images that are not embedded.
 */
export async function checkLayout(browser, htmlFile, { standalone = false } = {}) {
	const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
	const errors = [];
	const pageErrors = [];
	page.on("pageerror", (e) => pageErrors.push(String(e)));
	try {
		await page.goto(pathToFileURL(htmlFile).href, { waitUntil: "load" });
		await page.waitForFunction(() => window.__flowReady === true, null, { timeout: 15000 }).catch(() => {});
		for (const e of pageErrors) errors.push({ code: "page-error", where: "canvas", message: `The canvas script failed: ${e}` });
		const found = await page.evaluate((standalone) => {
			const out = [];
			const world = document.getElementById("world");
			world.style.transform = "none";
			const label = (el) => (el.querySelector("h1,h2,h3")?.textContent || el.textContent || "").trim().slice(0, 60);
			for (const img of document.querySelectorAll("img")) {
				const name = img.dataset.shot || img.getAttribute("src");
				if (!img.complete || img.naturalWidth === 0) out.push({ code: "image-broken", where: `shot "${name}"`, message: "The image did not load in the canvas." });
				else if (standalone && !img.currentSrc.startsWith("data:")) out.push({ code: "image-not-embedded", where: `shot "${name}"`, message: "The image is not embedded in the standalone file." });
			}
			const boxes = [...document.querySelectorAll(".card,.note,.goal,.panel,.title,.branchlabel,.rejoin")].map((el) => ({ el, r: el.getBoundingClientRect() }));
			const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
			for (let i = 0; i < boxes.length; i++)
				for (let j = i + 1; j < boxes.length; j++) {
					const a = boxes[i], b = boxes[j];
					if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
					if (hit(a.r, b.r)) out.push({ code: "overlap", where: `"${label(a.el)}" and "${label(b.el)}"`, message: "These two boxes overlap on the canvas." });
				}
			for (const { el } of boxes) if (el.scrollWidth > el.clientWidth + 2) out.push({ code: "text-spill", where: `"${label(el)}"`, message: "Text is wider than its box." });
			for (const line of document.querySelectorAll(".wires line")) {
				const r = line.getBoundingClientRect();
				const w = { left: r.left - 2, right: r.right + 2, top: r.top + 4, bottom: r.bottom - 4 };
				for (const b of boxes) if ((b.el.matches(".card") || b.el.matches(".note")) && hit(w, b.r)) out.push({ code: "wire-crosses", where: `"${label(b.el)}"`, message: "A branch wire runs through this box." });
			}
			return out;
		}, standalone);
		errors.push(...found);
	} finally {
		await page.close();
	}
	return errors;
}
