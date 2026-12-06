import type { CompanyPolicySettings } from "./model";

/** The attendance editor owns clock-in rules and the overtime alert. */
export function alertSettings(settings: CompanyPolicySettings): CompanyPolicySettings {
  return {
    version: 1,
    ...(settings.attendance === undefined ? {} : { attendance: settings.attendance }),
    ...(settings.labor?.overtimeRisk === undefined ? {} : { labor: { overtimeRisk: settings.labor.overtimeRisk } }),
  };
}

export function isAlertChange(key: string): boolean {
  return key.startsWith("attendance.") || key === "labor.overtimeRisk";
}

export function hasPaySettings(settings: CompanyPolicySettings): boolean {
  return Object.keys(settings.labor ?? {}).some(key => key !== "overtimeRisk");
}

/** Keep the reviewed revision's private inputs, including explicit nulls and empty overrides. */
export function mergePolicyAlerts(original: CompanyPolicySettings, submitted: CompanyPolicySettings): CompanyPolicySettings {
  const { overtimeRisk: _previousAlert, ...privateInputs } = original.labor ?? {};
  const alerts = alertSettings(submitted);
  if (!original.labor && !alerts.labor) return alerts;
  return { ...alerts, labor: { ...privateInputs, ...alerts.labor } };
}
