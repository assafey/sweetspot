/* sweetspot-visualizer.reaplugin
 *
 * Gets a Visualizer share code for a shot that is already on Visualizer.
 * Visualizer makes share codes on its website route /shots/<id>/share (not in
 * its API), and a skin running in the tablet's browser is not allowed to read
 * that answer, so Sweetspot asks this plugin to fetch it instead.
 * A code works for one to two hours; asking again for the same shot keeps
 * the code alive and may return the same code.
 */
/* exported createPlugin -- Decaid calls it */
function createPlugin(host) {
  "use strict";

  const VIS = "https://visualizer.coffee";
  const json = (status, body) => ({ status, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  async function share(visualizerId) {
    const id = String(visualizerId || "").trim();
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) throw new Error("visualizerId is missing or invalid");
    const res = await fetch(`${VIS}/shots/${encodeURIComponent(id)}/share`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Visualizer answered HTTP ${res.status}`);
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error("Visualizer did not return a code (is the shot on Visualizer?)"); }
    if (!data || !data.code) throw new Error("Visualizer did not return a code");
    return String(data.code).toUpperCase();
  }

  return {
    id: "sweetspot-visualizer.reaplugin",
    version: "0.1.0",

    onLoad() { host.log("Sweetspot Visualizer loaded"); },
    onUnload() {},
    onEvent() {},

    __httpRequestHandler(request) {
      const reply = (status, body) => ({ requestId: request.requestId, ...json(status, body) });
      if (request.endpoint === "status") return reply(200, { status: "online", version: "0.1.0" });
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
