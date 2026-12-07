// Creates the five HFZ service desk queues through the Dataverse Web API.
// Run in the browser console on https://<your-org>.crmX.dynamics.com/api/data/v9.2/WhoAmI
// Safe to run more than once.
(async () => {
  const api = "/api/data/v9.2/";
  const headers = { "Accept": "application/json", "Content-Type": "application/json; charset=utf-8", "OData-MaxVersion": "4.0", "OData-Version": "4.0" };
  const log = (m) => console.log("%c[HFZ] " + m, "color:#107C10;font-weight:bold");
  const names = ["HFZ Facilities", "HFZ Plumbing", "HFZ Access and Security", "HFZ Cleaning", "HFZ General"];
  for (const n of names) {
    const r = await fetch(api + "queues?$select=queueid&$filter=" + encodeURIComponent("name eq '" + n + "'"), { headers });
    if (!r.ok) throw new Error("GET queues -> " + r.status + " " + (await r.text()));
    if ((await r.json()).value.length) { log("Queue already exists: " + n); continue; }
    const c = await fetch(api + "queues", { method: "POST", headers, body: JSON.stringify({ name: n, description: "HFZ service desk queue", queueviewtype: 0 }) });
    if (!c.ok) throw new Error("Create " + n + " -> " + c.status + " " + (await c.text()));
    log("Queue created: " + n);
  }
  log("ALL QUEUES READY");
})().catch((e) => console.error("[HFZ] FAILED: " + e.message));
