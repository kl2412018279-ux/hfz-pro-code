using System;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace HFZ.Plugins
{
    /// <summary>
    /// Routes a new case to the team queue for its category.
    /// Register on: hfz_servicecase, Create, PostOperation, Synchronous.
    /// </summary>
    public class CaseRouting : IPlugin
    {
        public void Execute(IServiceProvider serviceProvider)
        {
            var context = (IPluginExecutionContext)serviceProvider.GetService(typeof(IPluginExecutionContext));
            var tracing = (ITracingService)serviceProvider.GetService(typeof(ITracingService));
            var factory = (IOrganizationServiceFactory)serviceProvider.GetService(typeof(IOrganizationServiceFactory));
            var service = factory.CreateOrganizationService(context.UserId);

            if (context.MessageName != "Create")
            {
                return;
            }
            if (!context.InputParameters.Contains("Target") || !(context.InputParameters["Target"] is Entity target))
            {
                return;
            }
            if (target.LogicalName != "hfz_servicecase")
            {
                return;
            }

            int? category = target.GetAttributeValue<OptionSetValue>("hfz_category")?.Value;
            string queueName = SlaRules.QueueFor(category);

            var query = new QueryExpression("queue")
            {
                ColumnSet = new ColumnSet("queueid"),
                TopCount = 1
            };
            query.Criteria.AddCondition("name", ConditionOperator.Equal, queueName);
            Entity queue = service.RetrieveMultiple(query).Entities.FirstOrDefault();

            if (queue == null)
            {
                tracing.Trace("Queue not found: " + queueName + ". Case not routed.");
                return;
            }

            var addToQueue = new OrganizationRequest("AddToQueue");
            addToQueue["Target"] = new EntityReference("hfz_servicecase", context.PrimaryEntityId);
            addToQueue["DestinationQueueId"] = queue.Id;
            service.Execute(addToQueue);

            tracing.Trace("Case routed to " + queueName);
        }
    }
}