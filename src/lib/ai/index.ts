import { GeminiProvider } from "./gemini";
import { NoAiProvider } from "./no-ai";
import type { AiProvider } from "./types";

/** Provider from env. No key → no-AI mode (stated in the UI), never a crash. */
export function providerFromEnv(env: Record<string, string | undefined> = process.env): AiProvider {
  if (env.GEMINI_API_KEY) return new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL || undefined);
  return new NoAiProvider();
}

export { NoAiProvider } from "./no-ai";
export * from "./types";
