-- Demo sandboxes created before deals existed: give every blogger at "agreed"/"published" a deal,
-- with the same pricing logic as the generator (platform price per 1000 views × audience size, a little noise).
-- Only demo/seed workspaces, and only bloggers without a deal yet.
INSERT INTO "deals" ("workspace_id", "blogger_id", "fee", "payment", "integration_url", "views", "published_on", "created_at", "updated_at")
SELECT
  x.workspace_id,
  x.id,
  greatest(1500, round(x.avg / 1000.0 * x.base * x.mult * (0.85 + x.r1 * 0.35) / 500) * 500)::int,
  (CASE
    WHEN x.status = 'published' THEN (CASE WHEN x.r3 < 0.8 THEN 'paid' ELSE 'prepaid' END)
    ELSE (CASE WHEN x.r3 < 0.4 THEN 'prepaid' ELSE 'unpaid' END)
  END)::payment_status,
  CASE WHEN x.status = 'published' THEN 'https://example.com/demo-integration/' || x.handle END,
  CASE WHEN x.status = 'published' THEN round(x.avg * (CASE WHEN x.subs >= 10000 AND x.subs < 50000 THEN 1.15 ELSE 1 END) * (0.7 + x.r2 * 0.8))::int END,
  CASE WHEN x.status = 'published' THEN x.published_on END,
  x.updated_at,
  x.updated_at
FROM (
  SELECT
    b.workspace_id, b.id, b.handle, b.status, b.updated_at,
    coalesce(s.subscribers, 10000) AS subs,
    coalesce(s.avg_views, round(coalesce(s.subscribers, 10000) * 0.2)) AS avg,
    CASE b.platform WHEN 'telegram' THEN 650 WHEN 'youtube' THEN 900 WHEN 'instagram' THEN 750 ELSE 420 END AS base,
    CASE
      WHEN coalesce(s.subscribers, 10000) < 10000 THEN 1.1
      WHEN coalesce(s.subscribers, 10000) < 50000 THEN 0.75
      WHEN coalesce(s.subscribers, 10000) < 200000 THEN 0.95
      WHEN coalesce(s.subscribers, 10000) < 1000000 THEN 1.2
      ELSE 1.45
    END AS mult,
    (abs(hashtext(b.id::text)) % 1000) / 1000.0 AS r1,
    (abs(hashtext(b.id::text || 'v')) % 1000) / 1000.0 AS r2,
    (abs(hashtext(b.id::text || 'p')) % 1000) / 1000.0 AS r3,
    (SELECT max(h.at)::date FROM "status_history" h WHERE h.blogger_id = b.id AND h.to_status = 'published') AS published_on
  FROM "bloggers" b
  JOIN "workspaces" w ON w.id = b.workspace_id AND w.kind IN ('demo', 'seed')
  LEFT JOIN LATERAL (
    SELECT bs.subscribers, bs.avg_views FROM "blogger_stats" bs
    WHERE bs.blogger_id = b.id AND bs.status = 'ok' ORDER BY bs.fetched_at DESC LIMIT 1
  ) s ON true
  WHERE b.status IN ('agreed', 'published')
    AND NOT EXISTS (SELECT 1 FROM "deals" d WHERE d.blogger_id = b.id)
) x;
