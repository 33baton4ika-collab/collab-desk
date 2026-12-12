import type { BloggerStatus } from "@/db/schema";
import { EXIT_STATUSES, FUNNEL_STAGES, STATUS_LABEL } from "./statuses";

export type FunnelStage = {
  status: BloggerStatus;
  label: string;
  /** bloggers whose status is this stage right now */
  current: number;
  /** bloggers that ever reached this stage or any later one */
  reached: number;
  /** reached / reached of the previous stage; null for the first stage or empty previous */
  conversion: number | null;
};

export type Funnel = {
  total: number;
  stages: FunnelStage[];
  exits: { status: BloggerStatus; label: string; current: number }[];
};

const RANK = new Map<BloggerStatus, number>(FUNNEL_STAGES.map((s, i) => [s, i]));

/**
 * Funnel from status history. "Reached" uses the furthest main stage a blogger ever got to,
 * so someone who replied without a tracked open still counts as having passed "opened"
 * (open tracking is unreliable) and a decline after a reply still counts as a reply.
 */
export function computeFunnel(
  bloggers: { id: string; status: BloggerStatus }[],
  history: { bloggerId: string; toStatus: BloggerStatus }[],
): Funnel {
  const maxRank = new Map<string, number>();
  for (const b of bloggers) maxRank.set(b.id, RANK.get(b.status) ?? 0);
  for (const h of history) {
    const r = RANK.get(h.toStatus);
    if (r === undefined || !maxRank.has(h.bloggerId)) continue;
    if (r > maxRank.get(h.bloggerId)!) maxRank.set(h.bloggerId, r);
  }

  const reachedAt = FUNNEL_STAGES.map(() => 0);
  for (const r of maxRank.values()) for (let i = 0; i <= r; i++) reachedAt[i]++;

  const current = new Map<BloggerStatus, number>();
  for (const b of bloggers) current.set(b.status, (current.get(b.status) ?? 0) + 1);

  return {
    total: bloggers.length,
    stages: FUNNEL_STAGES.map((status, i) => ({
      status,
      label: STATUS_LABEL[status],
      current: current.get(status) ?? 0,
      reached: reachedAt[i],
      conversion: i === 0 || reachedAt[i - 1] === 0 ? null : reachedAt[i] / reachedAt[i - 1],
    })),
    exits: EXIT_STATUSES.map((status) => ({ status, label: STATUS_LABEL[status], current: current.get(status) ?? 0 })),
  };
}
