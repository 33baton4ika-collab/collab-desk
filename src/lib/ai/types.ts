/** Facts about a blogger that the AI may use. Anything not here is "invented" for the fact-checker. */
export type BloggerFacts = {
  name: string;
  handle: string;
  platform: string;
  niche: string | null;
  subscribers: number | null;
  avgViews: number | null;
  postsPerWeek: number | null;
  recentTitles: string[];
};

export type FactCheckClaim = { claim: string; supported: boolean; reason: string };

export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: "rate_limited" | "blocked" | "bad_response" | "config" | "unavailable",
  ) {
    super(message);
  }
}

export interface AiProvider {
  /** Stored in messages.model; "none" means the text was assembled without AI. */
  readonly model: string;
  readonly usesAi: boolean;
  writePersonal(facts: BloggerFacts): Promise<string>;
  /** Second pass: list statements about the blogger and whether the facts support them. */
  factCheck(text: string, facts: BloggerFacts): Promise<FactCheckClaim[]>;
}
