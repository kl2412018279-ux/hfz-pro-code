# HFZ Pro-Code Extensions (PCF + C# Plugin)

Pro-code extensions for **HFZ Operations**, a model-driven Power App for a fictional free-zone leasing team (Units, Tenants, Leases, Permits, Inspections on Dataverse).

This repo adds the two things low-code alone cannot do well:

| Piece | Tech | What it does |
|---|---|---|
| **Lease Countdown** (PCF control) | TypeScript, React 16, Power Apps Component Framework | Replaces the plain *End Date* box with a date picker plus a coloured badge: green (>90 days), amber (30–90), red (<30), dark (expired). Two-way bound, respects read-only state. |
| **PreventDoubleBooking** (Dataverse plug-in) | C#, .NET Framework 4.8, Dataverse SDK | Runs server-side before every Lease create/update. Blocks saving if the same Unit already has another *Active* or *Expiring* lease with overlapping dates. Works from every entry point: app, Excel import, Power Automate, API. |

> All data is fictional and lives in a Power Apps Developer environment.

---

## Screenshots

| | |
|---|---|
| ![PCF in test harness](docs/screenshots/01-pcf-test-harness.png) | ![Countdown on the Lease form](docs/screenshots/02-lease-countdown-form.png) |
| PCF control in the local test harness | Control live on the Lease form ("39 days left") |
| ![Plugin registered via Web API](docs/screenshots/03-plugin-registered-webapi.png) | ![Double booking blocked](docs/screenshots/04-double-booking-blocked.png) |
| Plug-in package, steps and image registered through the Dataverse Web API | Double booking blocked by the plug-in |

---

## Architecture

```mermaid
flowchart LR
    U[User in HFZ Operations app] -->|edits End Date| PCF[Lease Countdown PCF<br/>TypeScript + React]
    PCF -->|getOutputs| DV[(Dataverse<br/>hfz_lease)]
    U -->|Save lease| DV
    DV -->|Create / Update<br/>PreOperation, sync| PL[PreventDoubleBooking<br/>C# plug-in]
    PL -->|QueryExpression:<br/>same unit, Active/Expiring,<br/>overlapping dates| DV
    PL -->|clash found| ERR[InvalidPluginExecutionException<br/>Business Process Error shown to user]
```

---

## 1. Lease Countdown (PCF)

`pcf/LeaseCountdown/`

- **Virtual (React) control** using the platform's shared React library, so the bundle is only ~8 KB.
- Manifest uses a **type-group** so it binds to both *Date Only* and *Date and Time* columns.
- `Countdown.tsx`: pure function `getStatus(endDate, today)` decides the label and colour; the component renders a native date input and the badge.
- `index.ts`: passes `context.parameters.endDate.raw` into the component and returns the new value from `getOutputs()` after `notifyOutputChanged()`.
- Disabled automatically when the form is read-only (for example, when a business rule locks terminated leases).

| Days until end | Badge |
|---|---|
| more than 90 | green "N days left" |
| 30 – 90 | amber "N days left" |
| 1 – 29 / today | red "N days left" / "Ends today" |
| past | dark "Expired N days ago" |

Build and test locally:

```powershell
cd pcf/LeaseCountdown
npm install
npm run build
npm start watch      # opens the test harness on localhost:8181
pac pcf push --publisher-prefix hfz
```

---

## 2. PreventDoubleBooking (C# plug-in)

`plugins/HFZ.Plugins/PreventDoubleBooking.cs`

**Rule:** a Unit cannot have two *Active/Expiring* leases whose dates overlap. *Expired* and *Terminated* leases free the unit.

Overlap test used in the query:

```
other.Start <= this.End   AND   (other.End >= this.Start  OR  other.End is empty)
```

Design choices:

- **PreOperation, synchronous**: the error stops the transaction before anything is written.
- **Update step uses filtering attributes** (`hfz_unit, hfz_startdate, hfz_enddate, hfz_leasestatus`), so editing rent does not run the check.
- **Pre Image** (`PreImage`) supplies unchanged values on update, because the Target only holds changed columns.
- Excludes the record itself on update, checks `statecode = Active`, `TopCount = 1` for a cheap query.
- Uses `ITracingService` for diagnostics.

| Registration | Value |
|---|---|
| Table | `hfz_lease` |
| Messages | Create, Update |
| Stage / Mode | PreOperation (20) / Synchronous |
| Update filtering attributes | `hfz_unit, hfz_startdate, hfz_enddate, hfz_leasestatus` |
| Pre Image | `PreImage` with the same four columns |

### Tests (run in the app)

| # | Scenario | Expected | Result |
|---|---|---|---|
| 1 | New Active lease on A-101 overlapping LSE-1001 | Blocked | ✅ Blocked |
| 2 | Same lease moved to after LSE-1001 ends | Saves | ✅ Saved |
| 3 | Edit Start Date back into the overlap | Blocked (Update + Pre Image) | ✅ Blocked |
| 4 | Overlapping but status = Terminated | Saves | ✅ Saved |

---

## Registering the plug-in through the Web API

The Plug-in Registration Tool (a .NET Framework app) could not connect from the work laptop: its TLS connection was rejected by the device's security software (`The remote certificate is invalid according to the validation procedure`). The browser trusted the same connection, so registration was done with a small script that calls the **Dataverse Web API** from the browser console, creating the same records the tool would:

1. `pluginpackages`: upload the `.nupkg` (base64)
2. `pluginassemblies` / `plugintypes`: wait for the assembly, find the plug-in type
3. `sdkmessageprocessingsteps`: Create and Update steps (stage 20, mode 0)
4. `sdkmessageprocessingstepimages`: the `PreImage`

The script is idempotent (skips anything that already exists): [`tools/register-plugin.js`](tools/register-plugin.js).

```powershell
# copy the package as base64 before running the script
[Convert]::ToBase64String([IO.File]::ReadAllBytes("plugins\HFZ.Plugins\bin\Release\HFZ.Plugins.1.0.0.nupkg")) | Set-Clipboard
```

---

## What broke and how it was fixed

| Problem | Cause | Fix |
|---|---|---|
| `pac` install failed: *DotnetToolSettings.xml not found* | PAC CLI 2.x needs .NET 10 | Installed .NET 10 SDK alongside .NET 8 |
| npm / VS Code: *self signed certificate in chain* | Device security software inspects TLS | `NODE_USE_SYSTEM_CA=1` so Node trusts the Windows certificate store (no security switched off) |
| Build error `pcf-1010` | Control files were deleted by mistake | Recreated manifest, `index.ts`, `Countdown.tsx` |
| Plug-in Registration Tool could not log in | Same TLS inspection, older .NET Framework client | Registered through the Web API from the browser |

---

## Repo layout

```
hfz-pro-code/
├─ pcf/LeaseCountdown/          PCF project (TypeScript + React)
│  └─ LeaseCountdown/           ControlManifest.Input.xml, index.ts, Countdown.tsx
├─ plugins/HFZ.Plugins/         C# plug-in package project
│  └─ PreventDoubleBooking.cs
├─ tools/register-plugin.js     Web API registration script
└─ docs/screenshots/
```

## Tools

Power Apps Component Framework · TypeScript · React · Node.js · Power Platform CLI (`pac pcf`, `pac plugin`) · C# · .NET Framework 4.8 · Dataverse SDK · Dataverse Web API · Model-driven apps · Dataverse
