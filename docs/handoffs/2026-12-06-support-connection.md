# NEVORA support connection

## Development check

The local check started from `development` at `12263073083a2e5fc387a4728ed13ead7b346cc4`. It uses the sign-in answers already maintained in [the English support policy](../../src/lib/legal/policies.ts) and [the Spanish support copy](../../src/app/support/copy.ts). Each request contains one fixed fictional question and the corresponding sign-in article. The model can indicate whether the article answers the question or human support is needed. NEVORA supplies the article and the existing support email link in both cases, including when Claude is unavailable.

The CLI runs locally and reports whether the article and contact are available. It prints the model decision and connection status for each language. The check uses no workplace data and sends no email. Two approved live requests through the scoped NEVORA Support service account returned `answer` in English and Spanish on December 6, 2026. The development credential is stored in the operator's login Keychain and expires on January 5, 2027.

```sh
npm test -- connection-check.test.ts
node --conditions=react-server --import ./scripts/node-server-context.mjs --import tsx scripts/check-support-connection.mts
```

The unit tests simulate the Anthropic Messages API. They cover both languages, the existing recovery link, the handoff decision, a missing key, API throttling and outages, and invalid or unavailable replies. The live flag with the Support credential unset exits before making a request.

## Live connection

The public Support page resolves general questions in the browser. Signed-in Help can send a recognized topic and language to Claude. The browser keeps the typed question, and the server sends a predefined question and the corresponding Help article. Claude can choose the article or a human handoff. NEVORA renders its own Help text and mailbox link. The same articles remain available when Claude, authentication or the rate-limit store is unavailable. Neither flow changes any account or workplace record.

The hosted provider reads three server-only settings. The `development` Preview is configured with `NEVORA_SUPPORT_ANTHROPIC_API_KEY` as a sensitive secret, `NEVORA_SUPPORT_AI=on`, and `NEVORA_SUPPORT_AI_UNTIL=2026-12-18T00:00:00Z`, the verified expiry of the current grant. Anthropic Console shows a $5 monthly workspace spend cap. Extend the cutoff only after checking the next grant and key life. Set the switch to `off` and redeploy the verified target to stop provider traffic. The local Help panel continues to work. Calls require a signed-in session, and counters allow up to four per user and 75 total per workspace per 15-minute window. A provider error retrieves the same local article.

An email link opens the user's mail app, and the handoff can copy the same support address. The sending Gmail account accepted synthetic delivery check `NV-SUPPORT-1206-A`. Receipt and reply remain unverified in the destination inbox.

Run the following after loading the dedicated credential into the development test process. A successful check returns `responded` and `answer` in both languages. The check makes at most two requests to the [Anthropic Messages API](https://platform.claude.com/docs/en/api/messages).

```sh
node --conditions=react-server --import ./scripts/node-server-context.mjs --import tsx scripts/check-support-connection.mts --live
```
