# Commerce roles and execution

- `server.ts` starts the request receiver. `worker-cli.ts` and the scheduled
  adapter use worker runtime mode. Worker credentials and connection limits
  differ from the webhook receiver.
- Provider-side events and retryable worker operations are recorded against
  the commerce catalog. Reuse the existing operation keys, outbox and
  reconciliation paths before adding a retry or follow-up.
- Test with the existing fictional configuration and backed fixtures. Keep
  actual billing, payment delivery, mail and migrations behind the intended
  environment configuration.
