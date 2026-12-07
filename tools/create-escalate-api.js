// Creates the hfz_EscalateCase Custom API (bound to hfz_servicecase) and links it to
// the HFZ.Plugins.EscalateCase plug-in type. Adds it to the HFZPlatform solution.
// Run in the browser console on https://<your-org>.crmX.dynamics.com/api/data/v9.2/WhoAmI
// Safe to run more than once.
(async () => {
  const api = "/api/data/v9.2/";
  const headers = { "Accept": "application/json", "Content-Type": "application/json; charset=utf-8", "OData-MaxVersion": "4.0", "OData-Version": "4.0", "MSCRM.SolutionUniqueName": "HFZPlatform" };
  const log = (m) => console.log("%c[HFZ] " + m, "color:#107C10;font-weight:bold");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function get(path) {
    const r = await fetch(api + path, { headers });
    if (!r.ok) throw new Error("GET " + path + " -> " + r.status + " " + (await r.text()));
    return (await r.json()).value;
  }

  let type;
  for (let i = 0; i < 10 && !type; i++) {
    type = (await get("plugintypes?$select=plugintypeid&$filter=typename eq 'HFZ.Plugins.EscalateCase'"))[0];
    if (!type) await sleep(3000);
  }
  if (!type) throw new Error("Plugin type HFZ.Plugins.EscalateCase not found. Upload the package first.");

  const existing = (await get("customapis?$select=customapiid&$filter=uniquename eq 'hfz_EscalateCase'"))[0];
  if (existing) {
    log("Custom API already exists");
  } else {
    const body = {
      uniquename: "hfz_EscalateCase",
      name: "Escalate Case",
      displayname: "Escalate Case",
      description: "Raises a service case to High priority, flags it as escalated and adds a note.",
      bindingtype: 1,
      boundentitylogicalname: "hfz_servicecase",
      isfunction: false,
      isprivate: false,
      allowedcustomprocessingsteptype: 0,
      "PluginTypeId@odata.bind": "/plugintypes(" + type.plugintypeid + ")",
      CustomAPIRequestParameters: [
        { uniquename: "Reason", name: "Reason", displayname: "Reason", description: "Why the case is escalated", type: 10, isoptional: true }
      ],
      CustomAPIResponseProperties: [
        { uniquename: "Message", name: "Message", displayname: "Message", description: "Result message", type: 10 }
      ]
    };
    const r = await fetch(api + "customapis", { method: "POST", headers, body: JSON.stringify(body) });
    if (!r.ok) throw new Error("Create Custom API -> " + r.status + " " + (await r.text()));
    log("Custom API hfz_EscalateCase created");
  }
  log("ALL DONE - Custom API ready");
})().catch((e) => console.error("[HFZ] FAILED: " + e.message));
