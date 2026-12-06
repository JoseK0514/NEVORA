# Testing Publish change safely in the Preview

Dec 5, 2026. Traced in code at release candidate `30f4c18b`. Nobody ran this against the hosted Preview.

## What Publish change does

In Find cover, **Review replacement → Publish change** saves the new assignee and publishes the change, so the team can see it. Then it notifies people in two ways:

- **In-app:** it writes a notification for the employees the change affects. They see it in their Updates, in that workspace.
- **Push:** it queues a push message. The notification worker sends it only if push delivery is on (see below).

It doesn't send email or text messages. In the app code, email only handles sign-in, invitations, contact confirmation and operations alerts.

## The settings that control push

| Setting | Safe value for the Preview | What it does |
| --- | --- | --- |
| `PUSH_ENVIRONMENT` | `test` | In `test`, the worker delivers only to the accounts in `PUSH_TEST_ACCOUNT_IDS`. The app refuses `production` on a Vercel preview or development deployment. |
| `PUSH_DELIVERY_ENABLED` | unset, or `true` only with the test list below | Push is off unless this is `true`. |
| `PUSH_TEST_DELIVERY_ENABLED` | `true` only to test push | Allows delivery in `test` mode, to listed accounts only. |
| `PUSH_TEST_ACCOUNT_IDS` | fictional employee IDs only | The only accounts that can get a push in `test` mode. |
| `NATIVE_PUSH_DELIVERY_ENABLED` | unset | Native app push. Keep it off in the Preview. |

## Before anyone presses Publish change

1. Confirm you're in the Preview workspace and that every employee on the shift and on the cover list is fictional (for example Review E., Review N., QA H.).
2. Ask someone with access to the Preview's hosting settings to confirm the values in the table. **This step is still open**: no one has checked the Preview's actual values.
3. To test push, put only fictional employee IDs in `PUSH_TEST_ACCOUNT_IDS`. Otherwise leave push delivery off.
4. Publish once. Then check that the notification appears only in the fictional employee's Updates.
5. Never run this test in a workspace with real staff. In-app notifications don't depend on the push settings.

## In the design

The Review replacement sheet says who gets told before you publish ("We'll notify …"). The Preview prototype's notes for Find cover repeat this warning.
