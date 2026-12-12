import { DEMO_BRAND, NICHES } from "@/lib/demo/content";

export type TemplateVars = {
  name: string;
  handle: string;
  niche: string;
  brand: string;
  personal: string;
};

/** Human label for a niche key ("beauty" → "б'юті"); unknown niches pass through. */
export function nicheLabel(niche: string | null | undefined): string {
  if (!niche) return "";
  return NICHES.find((n) => n.key === niche)?.label ?? niche;
}

/** First name used in greetings: "Олена Тестова" → "Олена". */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

export function buildVars(
  b: { name: string; handle: string; niche: string | null },
  personal: string,
  brand = process.env.BRAND_NAME || DEMO_BRAND,
): TemplateVars {
  return { name: firstName(b.name), handle: `@${b.handle}`, niche: nicheLabel(b.niche), brand, personal };
}

/** Replace {var} with values. Unknown placeholders are left as is, so the placeholder check can catch them. */
export function renderTemplate(template: string, vars: TemplateVars): string {
  return template
    .replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k as keyof TemplateVars] : m))
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
