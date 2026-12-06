# NEVORA support connection

## Development check

The local check started from `development` at `12263073083a2e5fc387a4728ed13ead7b346cc4`. It uses the sign-in answers already maintained in [the English support policy](../../src/lib/legal/policies.ts) and [the Spanish support copy](../../src/app/support/copy.ts). Each request contains one fixed fictional question and the corresponding sign-in article. The model can indicate whether the article answers the question or human support is needed. NEVORA supplies the article and the existing support email link in both cases, including when Claude is unavailable.

The CLI runs locally and reports whether the article and contact are available. It prints the model decision and connection status for each language. The check uses no workplace data and sends no email. The hosted Help pages have no chat connected to this check.

```sh
npm test -- connection-check.test.ts
node --conditions=react-server --import ./scripts/node-server-context.mjs --import tsx scripts/check-support-connection.mts
```

The unit tests simulate the Anthropic Messages API. They cover both languages, the existing recovery link, the handoff decision, a missing key, API throttling and outages, and invalid or unavailable replies. The live flag with the Support credential unset exits before making a request.

## Live connection

1. Verify credit availability in the Anthropic Console organization that will own Support. Confirm the budget for the development test and create a dedicated Support workspace key stored under `NEVORA_SUPPORT_ANTHROPIC_API_KEY` in the approved secret store. The check uses only this key. Vercel metadata inspection showed the existing Fuel preview key and no dedicated Support key.
2. Load the dedicated key into the development test process from that store. Run the command below with `--live` and confirm both languages return `responded` with `answer`. The check makes up to two requests to the [Anthropic Messages API](https://platform.claude.com/docs/en/api/messages). Verify observed usage against the Support workspace in the Console.
3. Confirm who owns `support@thevelani.com` and verify receipt and reply with an authorized test. The current check verifies the address used for the handoff.
4. Codex owns backend and hosting. Claude owns placement in the existing Help and Support UI. Integrate and verify the bilingual experience on the development release. Production promotion requires Jose's approval of the verified release.

```sh
node --conditions=react-server --import ./scripts/node-server-context.mjs --import tsx scripts/check-support-connection.mts --live
```
