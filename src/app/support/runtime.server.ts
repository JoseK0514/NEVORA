import "server-only";

export function supportAiAvailable(environment: NodeJS.ProcessEnv = process.env, now = Date.now()) {
  const cutoff = Date.parse(environment.NEVORA_SUPPORT_AI_UNTIL ?? "");
  return environment.NEVORA_SUPPORT_AI === "on" &&
    !!environment.NEVORA_SUPPORT_ANTHROPIC_API_KEY?.trim() && cutoff > now;
}
