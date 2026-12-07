using System;

namespace HFZ.Plugins
{
    /// <summary>
    /// Pure business rules for Service Cases. No Dataverse calls here,
    /// so these can be unit tested on their own.
    /// </summary>
    public static class SlaRules
    {
        // Priority (hfz_priority)
        public const int PriorityHigh = 814520000;
        public const int PriorityNormal = 814520001;
        public const int PriorityLow = 814520002;

        // Case Status (hfz_casestatus)
        public const int StatusNew = 814520000;
        public const int StatusInProgress = 814520001;
        public const int StatusWaitingOnTenant = 814520002;
        public const int StatusResolved = 814520003;
        public const int StatusCancelled = 814520004;

        // SLA Status (hfz_slastatus)
        public const int SlaOnTrack = 814520000;
        public const int SlaAtRisk = 814520001;
        public const int SlaBreached = 814520002;
        public const int SlaMet = 814520003;

        // Category (hfz_category)
        public const int CategoryElectrical = 814520000;
        public const int CategoryPlumbing = 814520001;
        public const int CategoryAirConditioning = 814520002;
        public const int CategoryAccessCard = 814520003;
        public const int CategoryCleaning = 814520004;
        public const int CategoryOther = 814520005;

        /// <summary>Hours allowed to fix a case: High 4, Normal 24, Low 72.</summary>
        public static int TargetHours(int? priority)
        {
            if (priority == PriorityHigh) return 4;
            if (priority == PriorityLow) return 72;
            return 24;
        }

        public static DateTime DueBy(DateTime createdUtc, int? priority)
        {
            return createdUtc.AddHours(TargetHours(priority));
        }

        /// <summary>For an open case: Breached if past Due By, At Risk if 25% or less of the time is left.</summary>
        public static int OpenCaseSla(DateTime createdUtc, DateTime dueByUtc, DateTime nowUtc)
        {
            if (nowUtc > dueByUtc) return SlaBreached;
            double totalMinutes = (dueByUtc - createdUtc).TotalMinutes;
            double minutesLeft = (dueByUtc - nowUtc).TotalMinutes;
            if (totalMinutes > 0 && minutesLeft <= totalMinutes * 0.25) return SlaAtRisk;
            return SlaOnTrack;
        }

        /// <summary>For a resolved case: Met if resolved on or before Due By.</summary>
        public static int ResolvedCaseSla(DateTime dueByUtc, DateTime resolvedUtc)
        {
            return resolvedUtc <= dueByUtc ? SlaMet : SlaBreached;
        }

        /// <summary>Which team queue a category goes to.</summary>
        public static string QueueFor(int? category)
        {
            switch (category)
            {
                case CategoryElectrical:
                case CategoryAirConditioning:
                    return "HFZ Facilities";
                case CategoryPlumbing:
                    return "HFZ Plumbing";
                case CategoryAccessCard:
                    return "HFZ Access and Security";
                case CategoryCleaning:
                    return "HFZ Cleaning";
                default:
                    return "HFZ General";
            }
        }
    }
}