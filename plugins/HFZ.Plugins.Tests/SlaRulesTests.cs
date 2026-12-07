using System;
using HFZ.Plugins;
using Xunit;

namespace HFZ.Plugins.Tests
{
    public class SlaRulesTests
    {
        // A fixed start time so the tests give the same result every day
        private static readonly DateTime Created = new DateTime(2026, 12, 7, 2, 0, 0, DateTimeKind.Utc);

        // ---------- Target hours ----------
        [Theory]
        [InlineData(SlaRules.PriorityHigh, 4)]
        [InlineData(SlaRules.PriorityNormal, 24)]
        [InlineData(SlaRules.PriorityLow, 72)]
        public void TargetHours_matches_priority(int priority, int expectedHours)
        {
            Assert.Equal(expectedHours, SlaRules.TargetHours(priority));
        }

        [Fact]
        public void TargetHours_is_24_when_priority_is_empty()
        {
            Assert.Equal(24, SlaRules.TargetHours(null));
        }

        [Fact]
        public void DueBy_adds_the_target_hours_to_created_time()
        {
            Assert.Equal(Created.AddHours(4), SlaRules.DueBy(Created, SlaRules.PriorityHigh));
            Assert.Equal(Created.AddHours(72), SlaRules.DueBy(Created, SlaRules.PriorityLow));
        }

        // ---------- Open case SLA (4-hour case) ----------
        [Fact]
        public void Open_case_is_on_track_early()
        {
            DateTime due = Created.AddHours(4);
            Assert.Equal(SlaRules.SlaOnTrack, SlaRules.OpenCaseSla(Created, due, Created.AddHours(1)));
        }

        [Fact]
        public void Open_case_is_on_track_just_before_the_last_quarter()
        {
            DateTime due = Created.AddHours(4);
            DateTime now = Created.AddHours(2).AddMinutes(59); // 61 minutes left
            Assert.Equal(SlaRules.SlaOnTrack, SlaRules.OpenCaseSla(Created, due, now));
        }

        [Fact]
        public void Open_case_is_at_risk_with_25_percent_left()
        {
            DateTime due = Created.AddHours(4);
            DateTime now = Created.AddHours(3); // exactly 60 of 240 minutes left
            Assert.Equal(SlaRules.SlaAtRisk, SlaRules.OpenCaseSla(Created, due, now));
        }

        [Fact]
        public void Open_case_is_breached_after_due_by()
        {
            DateTime due = Created.AddHours(4);
            Assert.Equal(SlaRules.SlaBreached, SlaRules.OpenCaseSla(Created, due, due.AddMinutes(1)));
        }

        // ---------- Resolved case SLA ----------
        [Fact]
        public void Resolved_before_due_by_is_met()
        {
            DateTime due = Created.AddHours(4);
            Assert.Equal(SlaRules.SlaMet, SlaRules.ResolvedCaseSla(due, Created.AddHours(2)));
        }

        [Fact]
        public void Resolved_exactly_at_due_by_is_met()
        {
            DateTime due = Created.AddHours(4);
            Assert.Equal(SlaRules.SlaMet, SlaRules.ResolvedCaseSla(due, due));
        }

        [Fact]
        public void Resolved_after_due_by_is_breached()
        {
            DateTime due = Created.AddHours(4);
            Assert.Equal(SlaRules.SlaBreached, SlaRules.ResolvedCaseSla(due, due.AddMinutes(1)));
        }

        // ---------- Queue routing ----------
        [Theory]
        [InlineData(SlaRules.CategoryElectrical, "HFZ Facilities")]
        [InlineData(SlaRules.CategoryAirConditioning, "HFZ Facilities")]
        [InlineData(SlaRules.CategoryPlumbing, "HFZ Plumbing")]
        [InlineData(SlaRules.CategoryAccessCard, "HFZ Access and Security")]
        [InlineData(SlaRules.CategoryCleaning, "HFZ Cleaning")]
        [InlineData(SlaRules.CategoryOther, "HFZ General")]
        public void QueueFor_routes_each_category(int category, string expectedQueue)
        {
            Assert.Equal(expectedQueue, SlaRules.QueueFor(category));
        }

        [Fact]
        public void QueueFor_uses_general_when_category_is_empty()
        {
            Assert.Equal("HFZ General", SlaRules.QueueFor(null));
        }
    }
}