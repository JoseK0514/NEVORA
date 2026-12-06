BEGIN;
-- A company billed through the App Store closes too; the Owner cancels the Apple subscription in iPhone Settings
-- (docs/native/pricing-and-subscription-contract.md). Plan limits stay 15 and 30, the trial's 30.
ALTER TABLE workspace_closures DROP CONSTRAINT IF EXISTS workspace_closures_billing_check;
ALTER TABLE workspace_closures ADD CONSTRAINT workspace_closures_billing_check CHECK(billing IN ('stripe','apple','trial','none'));
COMMIT;
