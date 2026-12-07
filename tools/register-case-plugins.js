// Registers the Service Case plug-in steps (CaseLifecycle, CaseRouting) and the PreImage
// through the Dataverse Web API. Upload the package first with:
//   pac plugin push --pluginId <package id> --pluginFile .\bin\Release\HFZ.Plugins.<version>.nupkg --type Nuget
// Run in the browser console on https://<your-org>.crmX.dynamics.com/api/data/v9.2/WhoAmI
// Safe to run more than once.
(async () => {
  const api = "/api/data/v9.2/";
  const headers = { "Accept": "application/json", "Content-Type": "application/json; charset=utf-8", "OData-MaxVersion": "4.0", "OData-Version": "4.0" };
  const log = (m) => console.log("%c[HFZ] " + m, "color:#107C10;font-weight:bold");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function get(path) {
    const r = await fetch(api + path, { headers });
    if (!r.ok) throw new Error("GET " + path + " -> " + r.status + " " + (await r.text()));
    return (await r.json()).value;
  }
  async function post(path, body) {
    const r = await fetch(api + path, { method: "POST", headers: { ...headers, "Prefer": "return=representation" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error("POST " + path + " -> " + r.status + " " + (await r.text()));
    return await r.json();
  }

  const table = "hfz_servicecase";
  const steps = [
    { type: "HFZ.Plugins.CaseLifecycle", message: "Create", stage: 20 },
    { type: "HFZ.Plugins.CaseLifecycle", message: "Update", stage: 20, filter: "hfz_priority,hfz_casestatus", image: "createdon,hfz_dueby,hfz_casestatus" },
    { type: "HFZ.Plugins.CaseRouting", message: "Create", stage: 40 }
  ];

  const pkg = (await get("pluginpackages?$select=pluginpackageid,version&$filter=name eq 'hfz_HFZ.Plugins'"))[0];
  if (!pkg) throw new Error("Package hfz_HFZ.Plugins not found.");
  const asm = (await get("pluginassemblies?$select=pluginassemblyid,name&$filter=_packageid_value eq " + pkg.pluginpackageid))[0];
  if (!asm) throw new Error("Assembly not found in the package.");

  for (const s of steps) {
    let type;
    for (let i = 0; i < 10 && !type; i++) {
      type = (await get("plugintypes?$select=plugintypeid&$filter=typename eq '" + s.type + "' and _pluginassemblyid_value eq " + asm.pluginassemblyid))[0];
      if (!type) await sleep(3000);
    }
    if (!type) {
      type = await post("plugintypes", { typename: s.type, friendlyname: s.type, name: s.type, "pluginassemblyid@odata.bind": "/pluginassemblies(" + asm.pluginassemblyid + ")" });
      log("Plugin type created: " + s.type);
    }

    const stepName = s.type + ": " + s.message + " of " + table;
    let step = (await get("sdkmessageprocessingsteps?$select=sdkmessageprocessingstepid&$filter=name eq '" + stepName + "'"))[0];
    if (step) {
      log("Step already exists: " + stepName);
    } else {
      const msg = (await get("sdkmessages?$select=sdkmessageid&$filter=name eq '" + s.message + "'"))[0];
      const flt = (await get("sdkmessagefilters?$select=sdkmessagefilterid&$filter=primaryobjecttypecode eq '" + table + "' and _sdkmessageid_value eq " + msg.sdkmessageid))[0];
      const body = {
        name: stepName, description: stepName, stage: s.stage, mode: 0, rank: 1, supporteddeployment: 0,
        "eventhandler_plugintype@odata.bind": "/plugintypes(" + type.plugintypeid + ")",
        "sdkmessageid@odata.bind": "/sdkmessages(" + msg.sdkmessageid + ")",
        "sdkmessagefilterid@odata.bind": "/sdkmessagefilters(" + flt.sdkmessagefilterid + ")"
      };
      if (s.filter) body.filteringattributes = s.filter;
      step = await post("sdkmessageprocessingsteps", body);
      log("Step registered: " + stepName);
    }

    if (s.image) {
      const imgs = await get("sdkmessageprocessingstepimages?$select=name&$filter=_sdkmessageprocessingstepid_value eq " + step.sdkmessageprocessingstepid + " and entityalias eq 'PreImage'");
      if (imgs.length) {
        log("PreImage already exists on " + stepName);
      } else {
        await post("sdkmessageprocessingstepimages", { name: "PreImage", entityalias: "PreImage", imagetype: 0, messagepropertyname: "Target", attributes: s.image, "sdkmessageprocessingstepid@odata.bind": "/sdkmessageprocessingsteps(" + step.sdkmessageprocessingstepid + ")" });
        log("PreImage registered on " + stepName);
      }
    }
  }
  log("ALL DONE - case plugins registered");
})().catch((e) => console.error("[HFZ] FAILED: " + e.message));
