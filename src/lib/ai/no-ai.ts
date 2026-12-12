import type { AiProvider, BloggerFacts, FactCheckClaim } from "./types";

/**
 * Fallback without any model: a personal line assembled from the blogger's own data.
 * Used when no key is configured, the free quota is used up, or the AI call fails.
 */
export class NoAiProvider implements AiProvider {
  readonly usesAi = false;
  readonly model = "none";

  async writePersonal(f: BloggerFacts): Promise<string> {
    if (f.recentTitles.length) return `Нещодавно бачила ваш матеріал «${f.recentTitles[0]}», дуже в тему.`;
    return "Давно стежимо за вашим контентом і хотіли б попрацювати разом.";
  }

  async factCheck(): Promise<FactCheckClaim[]> {
    return []; // nothing generated, nothing to verify
  }
}
