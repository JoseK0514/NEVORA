/** Read the latest Owner choice inside the same database observation as the pay data.
 * Aliases in callers are static SQL. Match the version, array and boolean checks in readSettings. */
export function payToolsEnabledSql(workspace: string): string {
  return `EXISTS(SELECT 1 FROM (
   SELECT settings FROM nevora_workspace_presentation_revisions WHERE workspace_id=${workspace} ORDER BY revision DESC LIMIT 1
 ) active WHERE active.settings->'version'='1'::jsonb AND active.settings#>'{modules,payToolsEnabled}'='true'::jsonb
   AND jsonb_typeof(active.settings#>'{modules,disabled}')='array' AND NOT ((active.settings#>'{modules,disabled}') ? 'payStatements'))`;
}
