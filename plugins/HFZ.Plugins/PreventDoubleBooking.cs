using System;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace HFZ.Plugins
{
    /// <summary>
    /// Stops a Lease from being saved when the same Unit already has another
    /// Active or Expiring lease whose dates overlap.
    /// Register on: hfz_lease, Create + Update, PreOperation, Synchronous.
    /// Update step needs a Pre Image called "PreImage".
    /// </summary>
    public class PreventDoubleBooking : IPlugin
    {
        private const string LeaseTable = "hfz_lease";
        private const int StatusActive = 814520000;
        private const int StatusExpiring = 814520001;

        public void Execute(IServiceProvider serviceProvider)
        {
            var context = (IPluginExecutionContext)serviceProvider.GetService(typeof(IPluginExecutionContext));
            var tracing = (ITracingService)serviceProvider.GetService(typeof(ITracingService));
            var factory = (IOrganizationServiceFactory)serviceProvider.GetService(typeof(IOrganizationServiceFactory));
            var service = factory.CreateOrganizationService(context.UserId);

            if (!context.InputParameters.Contains("Target") || !(context.InputParameters["Target"] is Entity target))
            {
                return;
            }
            if (target.LogicalName != LeaseTable)
            {
                return;
            }

            // On Update, the Target only holds the columns that changed.
            // The Pre Image holds the values before the change.
            Entity preImage = context.PreEntityImages.Contains("PreImage") ? context.PreEntityImages["PreImage"] : null;

            bool isUpdate = context.MessageName == "Update";
            if (isUpdate &&
                !target.Contains("hfz_unit") &&
                !target.Contains("hfz_startdate") &&
                !target.Contains("hfz_enddate") &&
                !target.Contains("hfz_leasestatus"))
            {
                tracing.Trace("No booking-related column changed. Skipping.");
                return;
            }

            EntityReference unit = Get<EntityReference>(target, preImage, "hfz_unit");
            DateTime? start = Get<DateTime?>(target, preImage, "hfz_startdate");
            DateTime? end = Get<DateTime?>(target, preImage, "hfz_enddate");
            OptionSetValue status = Get<OptionSetValue>(target, preImage, "hfz_leasestatus");

            if (unit == null || start == null)
            {
                tracing.Trace("Unit or Start Date is empty. Skipping.");
                return;
            }

            // Expired and Terminated leases do not hold the unit.
            if (status != null && status.Value != StatusActive && status.Value != StatusExpiring)
            {
                tracing.Trace("Lease is not Active/Expiring. Skipping.");
                return;
            }

            if (end.HasValue && end.Value < start.Value)
            {
                throw new InvalidPluginExecutionException("End Date cannot be earlier than Start Date.");
            }

            // Find another Active/Expiring lease on the same unit where the dates overlap:
            // other.Start <= this.End  AND  (other.End >= this.Start OR other.End is empty)
            var query = new QueryExpression(LeaseTable)
            {
                ColumnSet = new ColumnSet("hfz_name"),
                TopCount = 1
            };
            query.Criteria.AddCondition("hfz_unit", ConditionOperator.Equal, unit.Id);
            query.Criteria.AddCondition("hfz_leasestatus", ConditionOperator.In, StatusActive, StatusExpiring);
            query.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);

            if (isUpdate)
            {
                query.Criteria.AddCondition("hfz_leaseid", ConditionOperator.NotEqual, context.PrimaryEntityId);
            }
            if (end.HasValue)
            {
                query.Criteria.AddCondition("hfz_startdate", ConditionOperator.LessEqual, end.Value);
            }

            var endFilter = new FilterExpression(LogicalOperator.Or);
            endFilter.AddCondition("hfz_enddate", ConditionOperator.GreaterEqual, start.Value);
            endFilter.AddCondition("hfz_enddate", ConditionOperator.Null);
            query.Criteria.AddFilter(endFilter);

            EntityCollection clashes = service.RetrieveMultiple(query);
            if (clashes.Entities.Count > 0)
            {
                string clashName = clashes.Entities[0].GetAttributeValue<string>("hfz_name") ?? "another lease";
                string unitName = string.IsNullOrEmpty(unit.Name) ? "This unit" : "Unit " + unit.Name;
                tracing.Trace("Double booking found: " + clashName);
                throw new InvalidPluginExecutionException(
                    unitName + " is already booked by " + clashName + " for overlapping dates. " +
                    "Choose another unit, change the dates, or end the other lease first.");
            }

            tracing.Trace("No clash found. Save allowed.");
        }

        private static T Get<T>(Entity target, Entity image, string column)
        {
            if (target.Contains(column))
            {
                return target.GetAttributeValue<T>(column);
            }
            if (image != null && image.Contains(column))
            {
                return image.GetAttributeValue<T>(column);
            }
            return default(T);
        }
    }
}