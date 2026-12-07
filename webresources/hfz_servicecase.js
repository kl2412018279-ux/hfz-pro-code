// HFZ Service Case form script
// Form OnLoad:  HFZ.ServiceCase.onLoad   (pass execution context)
// Button:       HFZ.ServiceCase.escalate (parameter: PrimaryControl)
var HFZ = window.HFZ || {};
window.HFZ = HFZ;

HFZ.ServiceCase = (function () {
    "use strict";

    // Choice values (same as SlaRules.cs)
    var STATUS_RESOLVED = 814520003;
    var STATUS_CANCELLED = 814520004;
    var SLA_AT_RISK = 814520001;
    var SLA_BREACHED = 814520002;

    function value(form, name) {
        var attr = form.getAttribute(name);
        return attr ? attr.getValue() : null;
    }

    // ---------- Form load ----------
    function onLoad(executionContext) {
        var form = executionContext.getFormContext();
        var status = form.getAttribute("hfz_casestatus");
        if (status) {
            status.addOnChange(function () {
                toggleFields(form);
                showSlaBanner(form);
            });
        }
        toggleFields(form);
        showSlaBanner(form);
    }

    // Resolved On is only shown for resolved cases
    function toggleFields(form) {
        var resolvedOn = form.getControl("hfz_resolvedon");
        if (resolvedOn) {
            resolvedOn.setVisible(value(form, "hfz_casestatus") === STATUS_RESOLVED);
        }
    }

    // Yellow / red banner when the SLA is at risk or breached
    function showSlaBanner(form) {
        form.ui.clearFormNotification("hfz_sla");
        var status = value(form, "hfz_casestatus");
        var sla = value(form, "hfz_slastatus");
        var due = value(form, "hfz_dueby");
        if (!due || status === STATUS_RESOLVED || status === STATUS_CANCELLED) {
            return;
        }
        var minutesLeft = Math.round((due.getTime() - Date.now()) / 60000);
        if (minutesLeft < 0 || sla === SLA_BREACHED) {
            form.ui.setFormNotification("SLA breached: this case was due " + due.toLocaleString() + ".", "ERROR", "hfz_sla");
        } else if (minutesLeft <= 60 || sla === SLA_AT_RISK) {
            form.ui.setFormNotification("SLA at risk: due in " + minutesLeft + " minutes.", "WARNING", "hfz_sla");
        }
    }

    // ---------- Escalate button ----------
    async function escalate(primaryControl) {
        var form = primaryControl;
        var id = form.data.entity.getId().replace(/[{}]/g, "");
        if (!id) {
            await Xrm.Navigation.openAlertDialog({ text: "Please save the case before escalating it." });
            return;
        }

        var answer = await Xrm.Navigation.openConfirmDialog({
            title: "Escalate case",
            text: "Raise this case to High priority and flag it as escalated?"
        });
        if (!answer.confirmed) {
            return;
        }

        Xrm.Utility.showProgressIndicator("Escalating case...");
        try {
            var request = {
                entity: { entityType: "hfz_servicecase", id: id },
                Reason: "Escalated from the case form",
                getMetadata: function () {
                    return {
                        boundParameter: "entity",
                        parameterTypes: {
                            entity: { typeName: "mscrm.hfz_servicecase", structuralProperty: 5 },
                            Reason: { typeName: "Edm.String", structuralProperty: 1 }
                        },
                        operationType: 0,
                        operationName: "hfz_EscalateCase"
                    };
                }
            };
            var response = await Xrm.WebApi.online.execute(request);
            var result = await response.json();
            Xrm.Utility.closeProgressIndicator();
            await form.data.refresh(false);
            form.ui.setFormNotification(result.Message, "INFO", "hfz_escalate");
            showSlaBanner(form);
        } catch (e) {
            Xrm.Utility.closeProgressIndicator();
            await Xrm.Navigation.openErrorDialog({ message: e.message });
        }
    }

    return {
        onLoad: onLoad,
        escalate: escalate
    };
})();