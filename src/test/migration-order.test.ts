import {readdir} from 'node:fs/promises';
import {describe, expect, it} from '@rstest/core';
import {BASE_MIGRATIONS, FINAL_MIGRATIONS, HELD_MIGRATIONS} from '../../db/migrations/order';
import {CURRENT_MIGRATIONS} from './integration/local-postgres';

// Guards D4 (saas-tenant-diagnosis-2026-10-20): duplicate numeric prefixes and
// held Phase F files make filename order wrong, so the explicit order must stay
// the single authority and must classify every file in db/migrations.
describe('migration order authority', () => {
  it('keeps the test adapter literal identical to the authoritative base order', () => {
    expect([...CURRENT_MIGRATIONS]).toEqual([...BASE_MIGRATIONS]);
  });

  it('classifies every migration file exactly once', async () => {
    const files = (await readdir('db/migrations')).filter(name => name.endsWith('.sql')).sort();
    const classified = [...BASE_MIGRATIONS, ...FINAL_MIGRATIONS, ...HELD_MIGRATIONS];
    expect(new Set(classified).size).toBe(classified.length);
    expect([...classified].sort()).toEqual(files);
  });

  it('keeps the final Company Access order and the held tenant files fixed', () => {
    // 0031 before 0032, both after the company and Owner exist; 0032 adoption
    // is immutable, so this order is part of the deployed contract. 0042 widens
    // 0032's invitation lifetime and must follow it.
    expect([...FINAL_MIGRATIONS]).toEqual(['0031_native_payroll.sql', '0032_company_access_invitations.sql', '0042_company_invitation_lifetime.sql', '0062_conversations.sql', '0100_fuel_communications_preview.sql']);
    expect([...HELD_MIGRATIONS]).toEqual(['0026_tenant_ownership_expand.sql', '0027_tenant_ownership_validate.sql']);
    expect(BASE_MIGRATIONS.some(file => (HELD_MIGRATIONS as readonly string[]).includes(file))).toBe(false);
  });
  it('installs workforce authority and PTO after the 0067 base schema', () => {
    expect(BASE_MIGRATIONS.indexOf('0070_scheduling_authority_pto.sql')).toBeGreaterThan(BASE_MIGRATIONS.indexOf('0067_owner_business_evidence.sql'));
  });
  it('installs saved language preferences after workforce authority in both bootstrap chains', () => {
    expect(BASE_MIGRATIONS.indexOf('0071_user_language_preferences.sql')).toBeGreaterThan(BASE_MIGRATIONS.indexOf('0070_scheduling_authority_pto.sql'));
  });
  it('keeps both independent PR34 files before the Clocker tail and the additive Publish changes and Owner review storage without prefix sorting', () => {
    // 0043 (Publish changes held-edit history) depends only on base tables and follows the Clocker tail; 0044/0045 are additive Owner AI storage.
    // 0069 (Clocker early clock-in grace) is additive and replaces clocker_resolve_schedule_context from 0015.
    // 0068 (optional employee employment dates) and 0069 are independent additive columns/tables.
    expect(BASE_MIGRATIONS.slice(BASE_MIGRATIONS.indexOf('0037_owner_briefing_reviews.sql'), BASE_MIGRATIONS.indexOf('0076_location_addresses.sql') + 1)).toEqual([
      '0037_owner_briefing_reviews.sql', '0038_read_path_indexes.sql', '0039_native_payroll_setup_records.sql',
      '0038_clocker_pin_operation_reference.sql', '0039_clocker_review_requests.sql',
      '0040_clocker_photo_policy_evidence.sql', '0041_clocker_photo_platform_cleanup.sql',
      '0043_schedule_pending_edits.sql', '0044_owner_advisor_notebook.sql', '0045_owner_coverage_actions.sql',
      '0046_native_push.sql',
  '0047_isolated_workspace_runtime.sql',
  '0048_self_service_onboarding.sql',
  '0049_initial_owner_activation.sql',
  '0050_onboarding_invitation_batch_authority.sql',
  '0051_onboarding_restore_receipts.sql',
  '0052_onboarding_canonical_revision.sql',
  '0053_onboarding_worker_capabilities.sql',
  '0054_onboarding_commerce_binding.sql',
  '0055_onboarding_commerce_worker_scope.sql',
  '0056_clocker_identified_person_limits.sql',
  '0057_management_time_close.sql',
  '0058_delegated_time_corrections.sql',
  '0059_payroll_export_business_identity.sql',
  '0060_monotonic_login_fence.sql',
  '0061_staff_tasks.sql',
      '0046_owner_advisor_memory.sql',
      '0063_initial_password_replacement.sql',
      '0065_scheduling_restrictions.sql',
      '0064_owner_company_knowledge.sql',
      '0066_owner_advisor_weekly.sql',
      '0067_owner_business_evidence.sql',
      '0068_employee_employment_dates.sql',
      '0069_clocker_early_grace.sql',
      '0070_scheduling_authority_pto.sql',
      '0071_user_language_preferences.sql',
      '0072_delegated_time_off.sql',
      '0073_pto_timecard_accrual.sql',
      '0074_puerto_rico_pto.sql',
      '0075_manager_open_shifts.sql',
      '0076_location_addresses.sql',
    ]);
  });

});
