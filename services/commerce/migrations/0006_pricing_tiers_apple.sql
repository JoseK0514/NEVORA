BEGIN;
-- Explicit operator migration; application startup/build never applies it.
-- Pricing tiers (docs/native/pricing-and-subscription-contract.md): up30, up50 and up100 go on sale; small and team stay
-- valid for subscriptions that started on them. Signup headcount goes up to 100.
ALTER TABLE commerce.businesses DROP CONSTRAINT IF EXISTS businesses_plan_key_check;
ALTER TABLE commerce.businesses ADD CONSTRAINT businesses_plan_key_check CHECK(plan_key IN ('small','team','up30','up50','up100'));
ALTER TABLE commerce.businesses DROP CONSTRAINT IF EXISTS businesses_employee_count_check;
ALTER TABLE commerce.businesses ADD CONSTRAINT businesses_employee_count_check CHECK(employee_count BETWEEN 1 AND 100);
ALTER TABLE commerce.checkout_intents DROP CONSTRAINT IF EXISTS checkout_intents_plan_key_check;
ALTER TABLE commerce.checkout_intents ADD CONSTRAINT checkout_intents_plan_key_check CHECK(plan_key IN ('small','team','up30','up50','up100'));
-- Which store bills the company: null before anything was bought. One store at a time.
ALTER TABLE commerce.businesses ADD COLUMN IF NOT EXISTS billing_source text CHECK(billing_source IN ('stripe','apple'));
-- The Apple subscription the company holds. One original transaction belongs to one company for good.
ALTER TABLE commerce.businesses ADD COLUMN IF NOT EXISTS apple_original_transaction_id text UNIQUE
 CHECK(apple_original_transaction_id IS NULL OR apple_original_transaction_id~'^[0-9]{1,32}$');
ALTER TABLE commerce.businesses ADD COLUMN IF NOT EXISTS apple_environment text CHECK(apple_environment IN ('Production','Sandbox'));
ALTER TABLE commerce.businesses ADD COLUMN IF NOT EXISTS apple_signed_at timestamptz;
UPDATE commerce.businesses SET billing_source='stripe' WHERE billing_source IS NULL AND stripe_subscription_id IS NOT NULL;
-- App Store Server Notifications already handled, by notificationUUID.
CREATE TABLE IF NOT EXISTS commerce.apple_notifications (
 notification_uuid uuid PRIMARY KEY, notification_type text NOT NULL CHECK(notification_type~'^[A-Z_]{1,64}$'),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
COMMIT;
