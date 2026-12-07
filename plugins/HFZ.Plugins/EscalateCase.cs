using System;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace HFZ.Plugins
{
    /// <summary>
    /// Custom API: hfz_EscalateCase (bound to hfz_servicecase).
    /// Input:  Reason  (string, optional)
    /// Output: Message (string)
    /// Sets Priority = High and Escalated = Yes, then adds a note.
    /// CaseLifecycle then recalculates Due By automatically.
    /// </summary>
    public class EscalateCase : IPlugin
    {
        public void Execute(IServiceProvider serviceProvider)
        {
            var context = (IPluginExecutionContext)serviceProvider.GetService(typeof(IPluginExecutionContext));
            var tracing = (ITracingService)serviceProvider.GetService(typeof(ITracingService));
            var factory = (IOrganizationServiceFactory)serviceProvider.GetService(typeof(IOrganizationServiceFactory));
            var service = factory.CreateOrganizationService(context.UserId);

            var target = context.InputParameters.Contains("Target") ? context.InputParameters["Target"] as EntityReference : null;
            if (target == null || target.LogicalName != "hfz_servicecase")
            {
                throw new InvalidPluginExecutionException("Escalate can only run on a Service Case.");
            }

            string reason = context.InputParameters.Contains("Reason") ? context.InputParameters["Reason"] as string : null;
            if (string.IsNullOrWhiteSpace(reason))
            {
                reason = "No reason given";
            }

            Entity current = service.Retrieve("hfz_servicecase", target.Id,
                new ColumnSet("hfz_name", "hfz_casenumber", "hfz_casestatus", "hfz_escalated"));

            int? status = current.GetAttributeValue<OptionSetValue>("hfz_casestatus")?.Value;
            if (status == SlaRules.StatusResolved || status == SlaRules.StatusCancelled)
            {
                throw new InvalidPluginExecutionException("This case is closed and cannot be escalated.");
            }
            if (current.GetAttributeValue<bool>("hfz_escalated"))
            {
                throw new InvalidPluginExecutionException("This case is already escalated.");
            }

            // 1. Raise priority and flag it (CaseLifecycle recalculates Due By)
            var update = new Entity("hfz_servicecase", target.Id);
            update["hfz_priority"] = new OptionSetValue(SlaRules.PriorityHigh);
            update["hfz_escalated"] = true;
            service.Update(update);

            // 2. Add a note to the case timeline
            var note = new Entity("annotation");
            note["subject"] = "Case escalated";
            note["notetext"] = "Reason: " + reason;
            note["objectid"] = new EntityReference("hfz_servicecase", target.Id);
            note["objecttypecode"] = "hfz_servicecase";
            service.Create(note);

            // 3. Return a message to the caller
            string number = current.GetAttributeValue<string>("hfz_casenumber") ?? "Case";
            context.OutputParameters["Message"] = number + " escalated to High priority.";
            tracing.Trace("Escalated " + number + ". Reason: " + reason);
        }
    }
}