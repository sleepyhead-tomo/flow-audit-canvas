// "Tiny Invoices": a fake app with invented data, used to try the skill end to end.
// Run: node server.mjs [port]   (sign in with demo@example.com / demo)
import http from "node:http";

const port = Number(process.argv[2] || 4173);
const invoices = [
	{ id: 1, client: "Northwind Bakery", amount: 1200, status: "Draft" },
	{ id: 2, client: "Blue Heron Studio", amount: 860, status: "Sent" },
	{ id: 3, client: "Fernhill Dental", amount: 2400, status: "Paid" },
];
const css = `body{font:15px/1.5 system-ui,sans-serif;margin:0;background:#f5f6f8;color:#1b1e24}
header{background:#1b1e24;color:#fff;padding:14px 28px;display:flex;justify-content:space-between}
header a{color:#cfd4dd;text-decoration:none;margin-left:16px}
main{max-width:920px;margin:32px auto;background:#fff;border:1px solid #dde1e7;border-radius:12px;padding:28px}
table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:10px 8px;border-bottom:1px solid #eceef2}
button,.btn{font:inherit;background:#2f4fd8;color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer;text-decoration:none;display:inline-block}
button.ghost{background:#fff;color:#1b1e24;border:1px solid #cfd4dd}
input{font:inherit;padding:8px 10px;border:1px solid #cfd4dd;border-radius:8px;width:280px;display:block;margin:4px 0 14px}
.banner{border-radius:8px;padding:10px 14px;margin:14px 0}.err{background:#fde8e6;color:#9c1d12}.ok{background:#dff5e4;color:#17663a}
.empty{text-align:center;color:#6b7280;padding:48px 0}.pill{border-radius:999px;padding:2px 10px;background:#eceef2;font-size:13px}
dialog{border:1px solid #cfd4dd;border-radius:12px;padding:24px;max-width:380px}`;
const page = (title, body, signedIn = true) =>
	`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title} · Tiny Invoices</title><style>${css}</style></head><body><header><b>Tiny Invoices</b>${signedIn ? '<span><a href="/invoices">Invoices</a><a href="/logout">Sign out</a></span>' : ""}</header><main>${body}</main></body></html>`;
const send = (res, status, body, headers = {}) => {
	res.writeHead(status, { "content-type": "text/html; charset=utf-8", ...headers });
	res.end(body);
};
const json = (res, status, body) => {
	res.writeHead(status, { "content-type": "application/json" });
	res.end(JSON.stringify(body));
};
const readBody = (req) =>
	new Promise((resolve) => {
		let s = "";
		req.on("data", (c) => (s += c));
		req.on("end", () => resolve(s));
	});

http
	.createServer(async (req, res) => {
		const url = new URL(req.url, `http://localhost:${port}`);
		const signedIn = /(^|;\s*)session=demo/.test(req.headers.cookie || "");
		const route = `${req.method} ${url.pathname}`;

		if (route === "GET /login")
			return send(res, 200, page("Sign in", `<h1>Sign in</h1>${url.searchParams.has("failed") ? '<div class="banner err">Wrong email or password.</div>' : ""}<form method="post" action="/login"><label>Email<input name="email" type="email"></label><label>Password<input name="password" type="password"></label><button>Sign in</button></form>`, false));
		if (route === "POST /login") {
			const form = new URLSearchParams(await readBody(req));
			if (form.get("email") === "demo@example.com" && form.get("password") === "demo") return send(res, 302, "", { location: "/invoices", "set-cookie": "session=demo; Path=/; HttpOnly" });
			return send(res, 302, "", { location: "/login?failed" });
		}
		if (route === "GET /logout") return send(res, 302, "", { location: "/login", "set-cookie": "session=; Path=/; Max-Age=0" });
		if (!signedIn) return send(res, 302, "", { location: "/login" });

		if (route === "GET /" || route === "GET /invoices") {
			const list = url.searchParams.has("empty") ? [] : invoices;
			const rows = list.map((i) => `<tr><td><a href="/invoices/${i.id}">#${i.id}</a></td><td>${i.client}</td><td>$${i.amount}</td><td><span class="pill">${i.status}</span></td></tr>`).join("");
			return send(res, 200, page("Invoices", `<div style="display:flex;justify-content:space-between;align-items:center"><h1>Invoices</h1><a class="btn" href="/invoices/new">New invoice</a></div>${list.length ? `<table><tr><th>No.</th><th>Client</th><th>Amount</th><th>Status</th></tr>${rows}</table>` : '<div class="empty">No invoices yet.<br>Create your first invoice to get paid.</div>'}`));
		}
		if (route === "GET /invoices/new")
			return send(res, 200, page("New invoice", `<h1>New invoice</h1><form id="f"><label>Client<input name="client"></label><label>Amount<input name="amount" type="number"></label><button>Save draft</button></form><div id="msg"></div><script>document.getElementById("f").onsubmit=async e=>{e.preventDefault();const r=await fetch("/api/invoices",{method:"POST",body:new URLSearchParams(new FormData(e.target))}).catch(()=>null);document.getElementById("msg").innerHTML=r&&r.ok?'<div class="banner ok">Draft saved.</div>':'<div class="banner err">Could not save the draft.</div>'}</script>`));
		const detail = /^\/invoices\/(\d+)$/.exec(url.pathname);
		if (req.method === "GET" && detail) {
			const inv = invoices.find((i) => i.id === Number(detail[1]));
			if (!inv) return send(res, 404, page("Not found", '<h1>Invoice not found</h1><p>It may have been deleted.</p><a class="btn" href="/invoices">Back to invoices</a>'));
			return send(res, 200, page(`Invoice #${inv.id}`, `<h1>Invoice #${inv.id}</h1><p>${inv.client} · $${inv.amount} · <span class="pill">${inv.status}</span></p><button id="send">Send to client</button> <button class="ghost" id="del">Delete</button><div id="msg"></div><dialog id="dlg"><h3>Delete this invoice?</h3><p>This cannot be undone.</p><button id="yes">Delete invoice</button> <button class="ghost" onclick="dlg.close()">Cancel</button></dialog><script>const msg=document.getElementById("msg"),dlg=document.getElementById("dlg");document.getElementById("send").onclick=async()=>{const r=await fetch("/api/invoices/${inv.id}/send",{method:"POST"}).catch(()=>null);msg.innerHTML=r&&r.ok?'<div class="banner ok">Sent to the client.</div>':'<div class="banner err">Sending failed. The invoice is still a draft.</div>'};document.getElementById("del").onclick=()=>dlg.showModal();document.getElementById("yes").onclick=async()=>{await fetch("/api/invoices/${inv.id}",{method:"DELETE"});location.href="/invoices"}</script>`));
		}
		if (route === "POST /api/invoices") {
			const form = new URLSearchParams(await readBody(req));
			invoices.push({ id: invoices.length + 1, client: form.get("client") || "Unnamed", amount: Number(form.get("amount")) || 0, status: "Draft" });
			return json(res, 201, { ok: true });
		}
		const sendTo = /^\/api\/invoices\/(\d+)\/send$/.exec(url.pathname);
		if (req.method === "POST" && sendTo) {
			const inv = invoices.find((i) => i.id === Number(sendTo[1]));
			if (inv) inv.status = "Sent";
			return json(res, inv ? 200 : 404, { ok: Boolean(inv) });
		}
		const del = /^\/api\/invoices\/(\d+)$/.exec(url.pathname);
		if (req.method === "DELETE" && del) {
			const at = invoices.findIndex((i) => i.id === Number(del[1]));
			if (at >= 0) invoices.splice(at, 1);
			return json(res, 200, { ok: true });
		}
		send(res, 404, page("Not found", "<h1>Page not found</h1>"));
	})
	.listen(port, () => console.log(`Tiny Invoices on http://localhost:${port}`));
