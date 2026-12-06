// Registers the HFZ.Plugins package, its Create/Update steps and the PreImage
// through the Dataverse Web API.
//
// How to run:
// 1. Copy the package as base64 (PowerShell):
//    [Convert]::ToBase64String([IO.File]::ReadAllBytes("plugins\HFZ.Plugins\bin\Release\HFZ.Plugins.1.0.0.nupkg")) | Set-Clipboard
// 2. Open https://<your-org>.crmX.dynamics.com/api/data/v9.2/WhoAmI in the browser (signed in).
// 3. Press F12 > Console, paste this script, press Enter, paste the base64 into the prompt.
//
// Safe to run more than once: anything that already exists is skipped.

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

  // 1. Upload the plugin package (skip if it already exists)
  const pkgName = "hfz_HFZ.Plugins";
  let pkg = (await get("pluginpackages?$select=pluginpackageid,name&$filter=name eq '" + pkgName + "'"))[0];
  if (pkg) {
    log("Package already exists");
  } else {
    const content = prompt("Paste the package text from PowerShell (Ctrl+V), then click OK");
    if (!content) throw new Error("No package text was pasted.");
    pkg = await post("pluginpackages", { name: pkgName, version: "1.0.0", content: content.trim() });
    log("Package uploaded");
  }

  // 2. Find the assembly inside the package
  let asm;
  for (let i = 0; i < 20 && !asm; i++) {
    asm = (await get("pluginassemblies?$select=pluginassemblyid,name&$filter=_packageid_value eq " + pkg.pluginpackageid))[0];
    if (!asm) await sleep(3000);
  }
  if (!asm) throw new Error("Could not find the assembly inside the package.");
  log("Assembly found: " + asm.name);

  // 3. Find (or create) the plugin type
  const typeName = "HFZ.Plugins.PreventDoubleBooking";
  let type = (await get("plugintypes?$select=plugintypeid,typename&$filter=typename eq '" + typeName + "' and _pluginassemblyid_value eq " + asm.pluginassemblyid))[0];
  if (!type) {
    type = await post("plugintypes", { typename: typeName, friendlyname: typeName, name: typeName, "pluginassemblyid@odata.bind": "/pluginassemblies(" + asm.pluginassemblyid + ")" });
    log("Plugin type created");
  } else {
    log("Plugin type found");
  }

  // 4. Register the Create and Update steps (PreOperation, Synchronous, Server)
  async function ensureStep(messageName, filteringAttributes) {
    const stepName = typeName + ": " + messageName + " of hfz_lease";
    let step = (await get("sdkmessageprocessingsteps?$select=sdkmessageprocessingstepid&$filter=name eq '" + stepName + "'"))[0];
    if (step) { log("Step already exists: " + messageName); return step; }
    const msg = (await get("sdkmessages?$select=sdkmessageid&$filter=name eq '" + messageName + "'"))[0];
    const filter = (await get("sdkmessagefilters?$select=sdkmessagefilterid&$filter=primaryobjecttypecode eq 'hfz_lease' and _sdkmessageid_value eq " + msg.sdkmessageid))[0];
    const body = {
      name: stepName,
      description: stepName,
      stage: 20,
      mode: 0,
      rank: 1,
      supporteddeployment: 0,
      "eventhandler_plugintype@odata.bind": "/plugintypes(" + type.plugintypeid + ")",
      "sdkmessageid@odata.bind": "/sdkmessages(" + msg.sdkmessageid + ")",
      "sdkmessagefilterid@odata.bind": "/sdkmessagefilters(" + filter.sdkmessagefilterid + ")"
    };
    if (filteringAttributes) body.filteringattributes = filteringAttributes;
    step = await post("sdkmessageprocessingsteps", body);
    log("Step registered: " + messageName);
    return step;
  }
  const attrs = "hfz_unit,hfz_startdate,hfz_enddate,hfz_leasestatus";
  await ensureStep("Create");
  const updateStep = await ensureStep("Update", attrs);

  // 5. Add the PreImage to the Update step
  const images = await get("sdkmessageprocessingstepimages?$select=name&$filter=_sdkmessageprocessingstepid_value eq " + updateStep.sdkmessageprocessingstepid + " and entityalias eq 'PreImage'");
  if (images.length) {
    log("PreImage already exists");
  } else {
    await post("sdkmessageprocessingstepimages", { name: "PreImage", entityalias: "PreImage", imagetype: 0, messagepropertyname: "Target", attributes: attrs, "sdkmessageprocessingstepid@odata.bind": "/sdkmessageprocessingsteps(" + updateStep.sdkmessageprocessingstepid + ")" });
    log("PreImage registered");
  }

  log("ALL DONE - plugin is registered");
})().catch((e) => console.error("[HFZ] FAILED: " + e.message));
