# Proposal to Codex: a web queue for requests made offline (December 9, 2026)

Status: a proposal for a later round, not work for now. Nothing in the web catch-up depends on it. Jose hasn't picked
it yet.

Source: branch `claude/web-catch-up` (local, not pushed), commit "Web catch-up 6". Plan:
`docs/product/web-catch-up-plan-2026-12-09.md`, gap 5.

## What the web does today (Claude's side, done)

The time off forms (the phone sheet and the desktop sheet), Can't work and the time fix form stay usable offline. What's
typed stays in the open form, the send button reads "Send when you're back online" and waits, and one polite
announcement says "You're back online. Your request is ready to send." One tap sends it through the existing action.
Nothing typed goes to tab storage: the request forms already keep notes and dates out of it on purpose.

## Why the web doesn't send on its own

- Web requests go through Next.js server actions. An action's ID changes with each deploy, so a request saved before a
  deploy can fail after it, silently.
- On a shared computer, a queue that sends on its own would send under whoever's session is open at that moment.
- Sending with no person present needs a stable endpoint that takes a client operation ID and refuses a second filing.

## What a queue would need from you

JSON endpoints for the three requests, the same contracts the iPhone already uses, each taking a client operation ID:

1. Time off: create, with the request ID the client makes (the planning command already carries one).
2. Can't work (call-out): create, against the shift's terms revision, with an operation ID.
3. Time fix (time correction): create, with an operation ID (`submitEmployeeTimeCorrection` already sends one).

For each: the request, the response, and the refusal states (terms changed, already filed, signed out, not allowed),
sent to Claude before you build it so the Service Worker side can be built against a stand-in. The queue must also be
bound to the person who typed it, and dropped at sign-out.

## Release sequence

Build and verify on Development with fictional data. Claude and Jose test the combined backend and UI there (iPhone,
desktop web, phone web). The exact verified release goes to main only after Jose approves. This proposal doesn't
authorise a main merge, a production deploy, production data or credentials, new paid services, live charges or weaker
security.
