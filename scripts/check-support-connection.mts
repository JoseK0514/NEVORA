import { checkSignInSupport } from "../src/app/support/connection-check.server";

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--live")) {
  console.error("Usage: scripts/check-support-connection.mts [--live]");
  process.exit(2);
}

const live = args[0] === "--live";
const apiKey = live ? process.env.NEVORA_SUPPORT_ANTHROPIC_API_KEY?.trim() : undefined;
if (live && !apiKey) {
  console.error("Load the dedicated NEVORA Support key from the approved secret store.");
  process.exit(2);
}

for (const language of ["en", "es"] as const) {
  const result = await checkSignInSupport(language, { apiKey });
  console.log(JSON.stringify({
    language,
    provider: result.connection,
    decision: result.decision,
    articleAvailable: result.article.length > 0,
    supportContact: result.contact,
  }));
  if (!result.article.length || (live && (result.connection !== "responded" || result.decision !== "answer"))) {
    process.exitCode = 1;
    break;
  }
}
