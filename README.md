# HFZ Operations Platform: Pro-Code + Automation (PCF, C# Plug-ins, Custom API, JavaScript, Power Automate)

Pro-code extensions for **HFZ Operations**, a model-driven Power App for a fictional free-zone leasing team (Units, Tenants, Leases, Permits, Inspections and a Service Desk on Dataverse).

The repo has three parts:

| Part | What it adds | Tech |
|---|---|---|
| **A. Leasing** | Lease Countdown control and a double-booking blocker | PCF (TypeScript + React), C# plug-in |
| **B. Service Desk** | A Dynamics 365-style case system: SLA timers, queue routing, an Escalate command, form scripting, an hourly SLA flow and unit tests | C# plug-ins, Custom API, JavaScript web resource, Power Automate, xUnit |
| **C. Automation Hub** | Teams adaptive cards with action buttons, daily lease renewal approvals, try/catch error handling with a reusable child flow, a custom connector to Bank Negara's API, and the whole solution exported to source control | Power Automate, Approvals, Teams, custom connector (OpenAPI), environment variables, Power Platform CLI |

| Piece | Tech | What it does |
|---|---|---|
| **Lease Countdown** | PCF, TypeScript, React | Replaces the End Date box with a date picker plus a green / amber / red / expired badge |
| **PreventDoubleBooking** | C# plug-in (PreOperation) | Blocks a lease if the same unit already has an Active/Expiring lease with overlapping dates |
| **CaseLifecycle** | C# plug-in (PreOperation) | Sets **Due By** from priority (High 4h, Normal 24h, Low 72h), stamps **Resolved On**, sets SLA **Met / Breached** |
| **CaseRouting** | C# plug-in (PostOperation) | Puts every new case into the right team **queue** by category |
| **hfz_EscalateCase** | Custom API + C# plug-in | Raises a case to High, flags it as escalated, adds a timeline note, returns a message |
| **Service Case form script** | JavaScript web resource | SLA at-risk / breached banner, shows Resolved On only when resolved, **Escalate** button that calls the Custom API |
| **Hourly SLA check** | Power Automate (scheduled) | Every hour marks open cases **At Risk** or **Breached** |
| **SlaRules tests** | xUnit, .NET 8 | 19 tests for the SLA maths and queue routing |
| **New case → Teams** | Power Automate + adaptive card | Posts every new case to Teams with **Start work / Escalate / Open case** buttons; the button press updates the case or calls the Custom API |
| **Lease renewal approval** | Power Automate + Approvals | Daily: leases ending within N days (environment variable) → approval → renew 12 months or mark Expiring and email |
| **Log flow error** | Child flow + Flow Log table | Reusable error logger called from every flow's **Catch** scope |
| **HFZ BNM Exchange Rates** | Custom connector (OpenAPI 2.0) | Official Bank Negara Malaysia rates; shows the rent in USD inside the approval |
| **Solution in Git** | `pac solution export / unpack` | Tables, forms, app, flows, connector, Custom API and plug-in steps as readable files in `solution/src` |

> All data is fictional and lives in a Power Apps Developer environment.

---

## Screenshots

### A. Leasing

| | |
|---|---|
| ![PCF in test harness](docs/screenshots/01-pcf-test-harness.png) | ![Countdown on the Lease form](docs/screenshots/02-lease-countdown-form.png) |
| PCF control in the local test harness | Control live on the Lease form ("39 days left") |
| ![Plugin registered via Web API](docs/screenshots/03-plugin-registered-webapi.png) | ![Double booking blocked](docs/screenshots/04-double-booking-blocked.png) |
| Plug-in package, steps and image registered through the Dataverse Web API | Double booking blocked by the plug-in |

### B. Service Desk

| | |
|---|---|
| ![Service cases](docs/screenshots/05-service-cases-list.png) | ![Queue routing](docs/screenshots/06-queue-routing.png) |
| Due By and SLA Status set by the plug-ins (Resolved case = Met) | Cases routed to team queues by category |
| ![Escalate confirm](docs/screenshots/07-escalate-confirm.png) | ![Custom API test](docs/screenshots/09-custom-api-console.png) |
| Escalate button (JavaScript) asks before calling the Custom API | Custom API: first call escalates, second call is refused |
| ![SLA flow run](docs/screenshots/10-sla-flow-run.png) | ![Unit tests](docs/screenshots/11-unit-tests.png) |
| Hourly SLA flow run | 19 xUnit tests passing |

![SLA breached banner](docs/screenshots/12-sla-breached-banner.png)
*Form script shows a live SLA-breached banner on an overdue case.*

![Escalate result](docs/screenshots/08-escalate-result.png)

### C. Automation Hub

| | |
|---|---|
| ![Teams card](docs/screenshots/13-teams-new-case-card.png) | ![Renewal approval](docs/screenshots/14-renewal-approval-usd.png) |
| New case posted to Teams with action buttons | Renewal approval with rent converted to USD by the BNM connector |
| ![Approvals history](docs/screenshots/15-approvals-history.png) | ![Lease renewed](docs/screenshots/16-lease-renewed.png) |
| One approved, one rejected | Approved lease extended 12 months (PCF badge now green) |
| ![Try catch](docs/screenshots/17-try-catch-run.png) | ![Connector test](docs/screenshots/18-bnm-connector-test.png) |
| Try fails on purpose → Catch logs it through the child flow | Custom connector test against the live Bank Negara API |

![Renewal flow run](docs/screenshots/19-renewal-flow-run.png)

---

## Architecture

```mermaid
flowchart LR
    subgraph Leasing
        U1[User edits Lease] --> PCF[Lease Countdown PCF<br/>TypeScript + React]
        U1 -->|Save| DB1{{PreventDoubleBooking<br/>PreOperation}}
    end

    subgraph ServiceDesk[Service Desk]
        U2[User saves Service Case] --> CL{{CaseLifecycle<br/>PreOperation}}
        CL -->|Due By, SLA, Resolved On| DV[(Dataverse)]
        DV --> CR{{CaseRouting<br/>PostOperation}}
        CR -->|AddToQueue| Q[Team queues]
        BTN[Escalate button<br/>JavaScript] -->|Xrm.WebApi.execute| API[hfz_EscalateCase<br/>Custom API]
        API --> ESC{{EscalateCase plug-in}}
        ESC -->|Priority High, note| DV
        FLOW[Hourly flow<br/>Power Automate] -->|At Risk / Breached| DV
    end

    RULES[SlaRules.cs<br/>pure C#] -.used by.-> CL
    RULES -.used by.-> CR
    TESTS[xUnit tests] -.test.-> RULES
```

---

## A. Leasing

### Lease Countdown (PCF)

`pcf/LeaseCountdown/`

- **Virtual (React) control** using the platform's shared React library (~8 KB bundle).
- Manifest uses a **type-group** so it binds to *Date Only* and *Date and Time* columns.
- `getStatus(endDate, today)` decides label and colour; `index.ts` passes the value in and returns it with `getOutputs()`.
- Turns read-only when the form is locked.

| Days until end | Badge |
|---|---|
| more than 90 | green "N days left" |
| 30 – 90 | amber "N days left" |
| 1 – 29 / today | red "N days left" / "Ends today" |
| past | dark "Expired N days ago" |

### PreventDoubleBooking (C# plug-in)

`plugins/HFZ.Plugins/PreventDoubleBooking.cs`

A unit cannot have two *Active/Expiring* leases whose dates overlap:

```
other.Start <= this.End   AND   (other.End >= this.Start  OR  other.End is empty)
```

| Registration | Value |
|---|---|
| Table / messages | `hfz_lease` · Create, Update |
| Stage / mode | PreOperation / Synchronous |
| Update filtering attributes | `hfz_unit, hfz_startdate, hfz_enddate, hfz_leasestatus` |
| Pre Image | `PreImage` with the same four columns |

| # | Scenario | Expected | Result |
|---|---|---|---|
| 1 | New Active lease on A-101 overlapping LSE-1001 | Blocked | ✅ |
| 2 | Same lease moved after LSE-1001 ends | Saves | ✅ |
| 3 | Edit Start Date back into the overlap | Blocked (Update + Pre Image) | ✅ |
| 4 | Overlapping but Terminated | Saves | ✅ |

---

## B. Service Desk

A tenant reports a problem, the desk logs a **Service Case**, and the system works out how urgent it is, when it must be fixed, which team handles it, and warns when the deadline is close. It copies how **Dynamics 365 Customer Service** works (cases, SLAs, queues, routing), built on plain Dataverse.

### Service Case table (`hfz_servicecase`)

| Column | Type | Filled by |
|---|---|---|
| Title, Description | Text | User |
| Case Number | Autonumber `CASE-1001` | Dataverse |
| Tenant, Unit | Lookups | User |
| Category | Choice (Electrical, Plumbing, Air-conditioning, Access card, Cleaning, Other) | User |
| Priority | Choice (High, Normal, Low) | User / Escalate |
| Case Status | Choice (New, In Progress, Waiting on Tenant, Resolved, Cancelled) | User |
| Due By | Date and time | **CaseLifecycle** |
| SLA Status | Choice (On Track, At Risk, Breached, Met) | **CaseLifecycle** / **hourly flow** |
| Resolved On | Date and time | **CaseLifecycle** |
| Escalated | Yes/No | **EscalateCase** |

### SLA rules (`plugins/HFZ.Plugins/SlaRules.cs`)

All business rules live in one **pure C# class** with no Dataverse calls, so they can be unit-tested and reused by every plug-in.

| Rule | Logic |
|---|---|
| Target hours | High 4 · Normal 24 · Low 72 |
| Due By | Created time + target hours |
| Open case | **Breached** if now > Due By · **At Risk** if 25% or less of the time is left · else **On Track** |
| Resolved case | **Met** if resolved on or before Due By · else **Breached** |
| Queue | Electrical / Air-con → Facilities · Plumbing → Plumbing · Access card → Access and Security · Cleaning → Cleaning · other → General |

### Plug-ins

| Plug-in | Registration | What it does |
|---|---|---|
| `CaseLifecycle` | Create + Update (filtering: `hfz_priority, hfz_casestatus`), PreOperation, sync, Pre Image `createdon, hfz_dueby, hfz_casestatus` | Sets Due By on create; recalculates it from the **original created time** when priority changes; stamps Resolved On and SLA Met/Breached on resolve; clears Resolved On on re-open |
| `CaseRouting` | Create, **PostOperation**, sync | Finds the queue by category and calls **AddToQueue** (PostOperation because the case must exist first) |
| `EscalateCase` | Main operation of the **hfz_EscalateCase** Custom API | Refuses closed or already-escalated cases; sets Priority High + Escalated; adds a timeline note; returns `Message` |

Escalating changes Priority, which triggers `CaseLifecycle`, which recalculates Due By. The plug-ins chain together without duplicating logic.

### Custom API `hfz_EscalateCase`

| Property | Value |
|---|---|
| Binding | Entity (`hfz_servicecase`) |
| Type | Action (not a function) |
| Request parameter | `Reason` (String, optional) |
| Response property | `Message` (String) |
| Created with | [`tools/create-escalate-api.js`](tools/create-escalate-api.js) (Web API deep insert) |

### Form script (`webresources/hfz_servicecase.js`)

| Feature | How |
|---|---|
| SLA banner | `formContext.ui.setFormNotification` WARNING (≤ 60 min or At Risk) / ERROR (past due or Breached) |
| Resolved On visibility | Shown only when Case Status = Resolved, updates on change |
| Escalate button | Modern command bar → **Run JavaScript** → confirm dialog → `Xrm.WebApi.online.execute` calls the bound Custom API → refresh form → show the returned message |

### Hourly SLA check (Power Automate)

Scheduled cloud flow in the HFZ Platform solution:

1. **List rows**: open cases only (`hfz_casestatus ne Resolved/Cancelled and hfz_dueby ne null`)
2. **Apply to each** → **Compose** the new SLA with the same 25% rule as `SlaRules`
3. **Condition**: update only when the value changed (no wasted writes)

### Tests

| # | Scenario | Expected | Result |
|---|---|---|---|
| 1 | New High case (Air-con) | Due By +4h, On Track, routed to HFZ Facilities | ✅ |
| 2 | New Low case | Due By +72h (12/7 → 12/10) | ✅ |
| 3 | Plumbing case Low → High | Due By recalculated from created time; routed to HFZ Plumbing | ✅ |
| 4 | Resolve before Due By | Resolved On set, SLA Met | ✅ |
| 5 | Escalate (button) | High, Escalated, note added, message shown | ✅ |
| 6 | Escalate twice | Refused: "already escalated" | ✅ |
| 7 | Hourly flow | Runs every hour, updates only changed cases | ✅ |
| 8 | `dotnet test` | 19 / 19 passing | ✅ |

```powershell
cd plugins/HFZ.Plugins.Tests
dotnet test
```

The test project targets .NET 8 and **links** `SlaRules.cs` directly, so the rules are tested without Dataverse or the .NET Framework plug-in runtime.

---

## C. Automation Hub

Flows that make HFZ Operations run by itself: the right person is told, approves and acts from Teams or Outlook without opening the app.

```mermaid
flowchart LR
    NEW[New Service Case] -->|Dataverse trigger| T1[New case to Teams]
    T1 -->|adaptive card| TEAMS[Teams: Start work / Escalate / Open case]
    TEAMS -->|Start work| UPD[(Case → In Progress)]
    TEAMS -->|Escalate| API[hfz_EscalateCase Custom API]
    SCHED[Daily 9 AM] --> T2[Lease renewal approval]
    ENV[[Env variable:<br/>HFZ Renewal Window Days]] --> T2
    BNM[(Bank Negara API)] -->|custom connector| T2
    T2 -->|Approvals| APPR{Approve?}
    APPR -->|Yes| REN[(End date +12 months, Active)]
    APPR -->|No| MAIL[Email + stays Expiring]
    T1 -. Catch .-> CHILD[Child flow: Log flow error]
    CHILD --> LOG[(Flow Log table)]
```

### Flows (all inside the HFZ Platform solution)

| Flow | Trigger | Highlights |
|---|---|---|
| **HFZ - New case to Teams** | Dataverse: Service Case added | Adaptive card (FactSet, Submit + OpenUrl actions), **Post adaptive card and wait for a response**, Switch on the button pressed, **Perform a bound action** calls the `hfz_EscalateCase` Custom API |
| **HFZ - Lease renewal approval** | Recurrence, daily 9 AM (UTC+8) | Reads an **environment variable** for the window, OData filter on Active leases ending soon, marks them Expiring first (no duplicate requests), **Start and wait for an approval**, `addToTime` for +12 months, Outlook email on reject |
| **HFZ - Log flow error** | Child flow (manual trigger, Respond to a Power App or flow) | Writes Flow Name, Error Message, Run Link and Related Record to the **Flow Log** table |
| **HFZ - Hourly SLA check** | Recurrence, hourly | From part B: At Risk / Breached for open cases |

### Error handling pattern

```
Try (Scope)
   Get my profile → Ask in Teams → Switch (start / escalate)
Catch (Scope, run after: has failed, has timed out)
   Filter array on result('Try') where status = Failed
   Run a Child Flow: HFZ - Log flow error  (flow name, error, run link, case number)
   Terminate: Failed   ← keeps the failure visible in run history
```

Tested by escalating a case twice: the Custom API refuses ("This case is already escalated"), Try fails, Catch logs the error with a link to the failed run.

### Custom connector: HFZ BNM Exchange Rates

| Item | Value |
|---|---|
| API | `https://api.bnm.gov.my/public` (Bank Negara Malaysia Open API, no key) |
| Definition | [`connectors/bnm-exchange-rate.swagger.json`](connectors/bnm-exchange-rate.swagger.json) (OpenAPI 2.0) |
| Operation | `GetExchangeRate` → `/exchange-rate/{currency_code}` |
| Required header | `Accept: application/vnd.BNM.API.v1+json`, hidden from makers with `x-ms-visibility: internal` |
| Used in | Renewal approval: *Monthly rent in USD (BNM rate yyyy-mm-dd)* using the average of buying and selling rate |

### ALM: the solution in source control

```powershell
pac solution export --name HFZPlatform --path .\solution\HFZPlatform.zip --overwrite
pac solution unpack --zipfile .\solution\HFZPlatform.zip --folder .\solution\src --allowDelete
```

`solution/src` holds 8 tables (incl. the BPF table), 2 security roles, business rules, the BPF, 4 cloud flows, the model-driven app and site map, a dashboard, the web resource, Custom API, plug-in package and steps, the custom connector and the environment variable, all as diffable XML/JSON. The zip is git-ignored. Before committing, the files were scanned for e-mail addresses and secrets.

### Tests

| # | Scenario | Expected | Result |
|---|---|---|---|
| 1 | New case | Teams card with case number, category, priority, due date | ✅ |
| 2 | **Start work** on the card | Case → In Progress | ✅ |
| 3 | **Escalate** on the card | Custom API runs: High, Escalated, timeline note | ✅ |
| 4 | Lease ending within 60 days | Approval request with USD rent | ✅ |
| 5 | Approve | End date +12 months, Active | ✅ |
| 6 | Reject | Stays Expiring, email sent | ✅ |
| 7 | Escalate an already-escalated case from Teams | Try fails → Catch → Flow Log row → run marked Failed | ✅ |
| 8 | Connector test (USD) | 200 OK with BNM rates | ✅ |

---

## Registering plug-ins through the Web API

The Plug-in Registration Tool (.NET Framework) could not connect from the work laptop because device security software inspects TLS (`The remote certificate is invalid according to the validation procedure`). The browser and `pac` (.NET 10) trusted the same connection, so:

| Task | How |
|---|---|
| First upload of the package | [`tools/register-plugin.js`](tools/register-plugin.js) (browser console, `pluginpackages`) |
| Later versions | `pac plugin push --pluginId <id> --pluginFile ...nupkg --type Nuget` |
| Steps and images | [`tools/register-case-plugins.js`](tools/register-case-plugins.js) (`sdkmessageprocessingsteps`, `sdkmessageprocessingstepimages`) |
| Queues | [`tools/create-queues.js`](tools/create-queues.js) |
| Custom API | [`tools/create-escalate-api.js`](tools/create-escalate-api.js) |

All scripts are idempotent: they skip anything that already exists.

---

## What broke and how it was fixed

| Problem | Cause | Fix |
|---|---|---|
| `pac` install failed: *DotnetToolSettings.xml not found* | PAC CLI 2.x needs .NET 10 | Installed .NET 10 SDK alongside .NET 8 |
| npm / VS Code: *self signed certificate in chain* | Device security software inspects TLS | `NODE_USE_SYSTEM_CA=1` so Node trusts the Windows store (nothing switched off) |
| Build error `pcf-1010` | Control files deleted by mistake | Recreated manifest, `index.ts`, `Countdown.tsx` |
| Plug-in Registration Tool could not log in | Same TLS inspection, older .NET Framework client | Registered through the Web API and `pac plugin push` |
| Table created as `crab7_servicecase` | Created outside the solution, so the default publisher was used | Deleted it, recreated inside **HFZ Platform** (`hfz_` prefix), set HFZ Platform as the preferred solution |
| Case Number showed `CASE--1001` | Autonumber adds its own dash after the prefix | Prefix changed from `CASE-` to `CASE` |
| Flow failed: *result must be a valid array* | Designer auto-added a second loop when dynamic content was picked | Rebuilt with one loop and expressions (`outputs('List_open_cases')?['body/value']`, `item()?[...]`) |
| Teams card showed empty Category and Priority | The Dataverse **trigger** returns choice numbers, not labels (`…FormattedValue` only comes from List rows / Get a row) | Mapped numbers to names with `createArray(...)[sub(value, 814520000)]` |
| Child flow failed: *hfz_runlink maximum length 100* | Run links are ~160 characters | Raised the column to 1000, then **re-selected the table in the flow step** because the connector caches column metadata |
| Parent flow looked stuck on *Run a Child Flow* | The parent kept retrying the failing child flow | Fixed the child; cancelled and resubmitted the stuck run |
| Renewal flow failed: *float invalid parameter* | BNM returns `middle_rate: null` for some sessions | Used the average of buying and selling rates |
| Solution export failed: BPF entity missing | The Tenant Onboarding BPF's own table was not in the solution | Added the `hfz_tenantonboarding` table to the solution |

---

## Repo layout

```
hfz-pro-code/
├─ pcf/LeaseCountdown/              PCF control (TypeScript + React)
├─ plugins/HFZ.Plugins/             C# plug-in package
│  ├─ PreventDoubleBooking.cs
│  ├─ SlaRules.cs                   pure business rules
│  ├─ CaseLifecycle.cs
│  ├─ CaseRouting.cs
│  └─ EscalateCase.cs               Custom API implementation
├─ plugins/HFZ.Plugins.Tests/       xUnit tests (.NET 8)
├─ webresources/hfz_servicecase.js  form script + Escalate button
├─ connectors/                      custom connector OpenAPI definition
├─ solution/src/                    whole HFZ Platform solution, unpacked
├─ tools/                           Web API registration scripts
└─ docs/screenshots/
```

## Tools

Power Apps Component Framework · TypeScript · React · C# · .NET Framework 4.8 · .NET 8 · Dataverse SDK · Dataverse Web API · Custom API · JavaScript (Xrm client API) · Power Automate · Approvals · Teams adaptive cards · Custom connectors (OpenAPI) · Environment variables · Child flows · xUnit · Power Platform CLI · Model-driven apps · Git/GitHub
