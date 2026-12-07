using System;
using Microsoft.Xrm.Sdk;

namespace HFZ.Plugins
{
    /// <summary>
    /// Keeps Due By, Resolved On and SLA Status correct.
    /// Register on: hfz_servicecase, Create + Update, PreOperation, Synchronous.
    /// Update filtering attributes: hfz_priority, hfz_casestatus.
    /// Update Pre Image "PreImage": createdon, hfz_dueby, hfz_casestatus.
    /// </summary>
    public class CaseLifecycle : IPlugin
    {
        public void Execute(IServiceProvider serviceProvider)
        {
            var context = (IPluginExecutionContext)serviceProvider.GetService(typeof(IPluginExecutionContext));
            var tracing = (ITracingService)serviceProvider.GetService(typeof(ITracingService));

            if (!context.InputParameters.Contains("Target") || !(context.InputParameters["Target"] is Entity target))
            {
                return;
            }
            if (target.LogicalName != "hfz_servicecase")
            {
                return;
            }

            DateTime nowUtc = DateTime.UtcNow;

            // ---------- New case ----------
            if (context.MessageName == "Create")
            {
                int? priority = target.GetAttributeValue<OptionSetValue>("hfz_priority")?.Value;
                if (target.GetAttributeValue<DateTime?>("hfz_dueby") == null)
                {
                    target["hfz_dueby"] = SlaRules.DueBy(nowUtc, priority);
                }
                target["hfz_slastatus"] = new OptionSetValue(SlaRules.SlaOnTrack);
                tracing.Trace("Create: Due By set from priority " + priority);
                return;
            }

            if (context.MessageName != "Update")
            {
                return;
            }

            // ---------- Changed case ----------
            Entity pre = context.PreEntityImages.Contains("PreImage") ? context.PreEntityImages["PreImage"] : null;
            DateTime createdUtc = (pre != null && pre.Contains("createdon")) ? pre.GetAttributeValue<DateTime>("createdon") : nowUtc;
            DateTime? dueBy = pre?.GetAttributeValue<DateTime?>("hfz_dueby");
            int? preStatus = pre?.GetAttributeValue<OptionSetValue>("hfz_casestatus")?.Value;

            // Priority changed: recalculate Due By from when the case was created
            if (target.Contains("hfz_priority"))
            {
                int? priority = target.GetAttributeValue<OptionSetValue>("hfz_priority")?.Value;
                dueBy = SlaRules.DueBy(createdUtc, priority);
                target["hfz_dueby"] = dueBy.Value;
                tracing.Trace("Priority changed. New Due By: " + dueBy.Value.ToString("o"));
            }

            int? status = target.Contains("hfz_casestatus")
                ? target.GetAttributeValue<OptionSetValue>("hfz_casestatus")?.Value
                : preStatus;

            if (status == SlaRules.StatusResolved)
            {
                // Only stamp Resolved On when the case is resolved now (not on later edits)
                if (target.Contains("hfz_casestatus") && preStatus != SlaRules.StatusResolved)
                {
                    target["hfz_resolvedon"] = nowUtc;
                    if (dueBy.HasValue)
                    {
                        target["hfz_slastatus"] = new OptionSetValue(SlaRules.ResolvedCaseSla(dueBy.Value, nowUtc));
                    }
                }
            }
            else
            {
                // Open (or re-opened) case
                if (target.Contains("hfz_casestatus"))
                {
                    target["hfz_resolvedon"] = null;
                }
                if (status != SlaRules.StatusCancelled && dueBy.HasValue)
                {
                    target["hfz_slastatus"] = new OptionSetValue(SlaRules.OpenCaseSla(createdUtc, dueBy.Value, nowUtc));
                }
            }
        }
    }
}