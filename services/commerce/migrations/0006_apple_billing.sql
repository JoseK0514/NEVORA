BEGIN;
-- Explicit operator migration; application startup/build never applies it.
-- App Store subscriptions (docs/native/pricing-and-subscription-contract.md). Plans stay small ($19) and team ($29),
-- sold on the web and in the App Store at the same price.
-- Small covers up to 30 active employees and Team up to 50 (Dec 6, 2026); signup takes 1 to 50.
ALTER TABLE commerce.businesses DROP CONSTRAINT IF EXISTS businesses_employee_count_check;
ALTER TABLE commerce.businesses ADD CONSTRAINT businesses_employee_count_check CHECK(employee_count BETWEEN 1 AND 50);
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
