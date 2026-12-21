/* sweetspot-visualizer.reaplugin
 *
 * Gets a Visualizer share code for a shot that is already on Visualizer.
 * Visualizer makes share codes on its website route /shots/<id>/share (not in
 * its API), and a skin running in the tablet's browser is not allowed to read
 * that answer, so Sweetspot asks this plugin to fetch it instead.
 * It signs in with the Visualizer email and password saved in its settings.
 * A code works for one to two hours; asking again for the same shot keeps
 * the code alive and may return the same code.
 */
/* exported createPlugin -- Decaid calls it */
function createPlugin(host) {
  "use strict";

  const VIS = "https://visualizer.coffee";
  const json = (status, body) => ({ status, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  // Visualizer hands out share codes only to a signed-in website session
  // (a cookie), not to its API. So the plugin signs in with the Visualizer
  // email and password the user saved, keeps the session cookie, and asks
  // for the code with it. The website signs in by email (not user name).
  let login = { user: "", pass: "" };
  let cookie = "";

  const cookiesOf = (res) => {
    const h = res && res.headers;
    const raw = h && typeof h.get === "function" ? h.get("set-cookie") : null;
    if (!raw) return [];
    return String(raw).split(/,(?=\s*[^;,=\s]+=)/).map((c) => c.split(";")[0].trim()).filter(Boolean);
  };
  const keepCookies = (res) => {
    const jar = {};
    cookie.split(";").map((c) => c.trim()).filter(Boolean).forEach((c) => { jar[c.split("=")[0]] = c; });
    cookiesOf(res).forEach((c) => { jar[c.split("=")[0]] = c; });
    cookie = Object.keys(jar).map((k) => jar[k]).join("; ");
  };
  const asHtml = (extra) => ({ Accept: "text/html", ...(cookie ? { Cookie: cookie } : {}), ...extra });

  async function signIn() {
    if (!login.user || !login.pass) throw new Error("Visualizer sign-in is missing: enter your email and password in Settings > App > Visualizer (Change)");
    if (login.user.indexOf("@") < 0) throw new Error("Visualizer's website signs in with your email address: use it in Settings > App > Visualizer (Change)");
    cookie = "";
    const page = await fetch(`${VIS}/session/new`, { method: "GET", headers: asHtml({}) });
    keepCookies(page);
    const html = await page.text();
    const m = /name="csrf-token"[^>]*content="([^"]+)"/.exec(html) || /content="([^"]+)"[^>]*name="csrf-token"/.exec(html) || /name="authenticity_token"[^>]*value="([^"]+)"/.exec(html);
    if (!m) throw new Error("Visualizer's sign-in page looked different than expected");
    const body = `authenticity_token=${encodeURIComponent(m[1])}&email=${encodeURIComponent(login.user)}&password=${encodeURIComponent(login.pass)}`;
    const res = await fetch(`${VIS}/session`, {
      method: "POST",
      redirect: "manual",
      headers: asHtml({ "Content-Type": "application/x-www-form-urlencoded" }),
      body,
    });
    keepCookies(res);
    const where = (res.headers && typeof res.headers.get === "function" && res.headers.get("location")) || "";
    if (/\/session\/new/.test(where)) { cookie = ""; throw new Error("Visualizer did not accept the saved email and password"); }
    if (!/session_id=/.test(cookie)) { cookie = ""; throw new Error("Visualizer did not accept the sign-in (no session came back)"); }
  }

  async function fetchCode(id) {
    const res = await fetch(`${VIS}/shots/${encodeURIComponent(id)}/share`, {
      method: "GET",
      headers: { Accept: "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    });
    const text = await res.text();
    if (!res.ok) { const e = new Error(`Visualizer answered HTTP ${res.status}`); e.status = res.status; throw e; }
    let data;
    try { data = JSON.parse(text); } catch (e) { const x = new Error("Visualizer did not return a code (is the shot on Visualizer?)"); x.status = 0; throw x; }
    if (!data || !data.code) throw new Error("Visualizer did not return a code");
    return String(data.code).toUpperCase();
  }

  async function share(visualizerId) {
    const id = String(visualizerId || "").trim();
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) throw new Error("visualizerId is missing or invalid");
    if (!cookie) await signIn();
    try { return await fetchCode(id); } catch (e) {
      // the session may have ended: sign in again once
      if (e.status === 406 || e.status === 401 || e.status === 302 || e.status === 0) { await signIn(); return fetchCode(id); }
      throw e;
    }
  }

  return {
    id: "sweetspot-visualizer.reaplugin",
    version: "0.2.0",

    onLoad(settings) {
      login = { user: String((settings && settings.Username) || "").trim(), pass: String((settings && settings.Password) || "") };
      cookie = "";
      host.log("Sweetspot Visualizer loaded");
    },
    onUnload() {},
    onEvent() {},

    __httpRequestHandler(request) {
      const reply = (status, body) => ({ requestId: request.requestId, ...json(status, body) });
      if (request.endpoint === "status") return reply(200, { status: "online", version: "0.2.0" });
      if (request.endpoint === "share") {
        if (request.method !== "POST") return reply(405, { error: "Use POST" });
        return share(request.body && request.body.visualizerId)
          .then((code) => reply(200, { code, validFor: "1-2 hours" }))
          .catch((e) => { host.log(`share failed: ${e.message}`); return reply(502, { error: e.message }); });
      }
      return reply(404, { error: "Endpoint not found" });
    },
  };
}
