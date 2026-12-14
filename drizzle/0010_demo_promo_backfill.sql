-- Demo sandboxes created before promo codes: give every deal a promo code (brand + blogger),
-- and every published integration promo-code orders and revenue, with the same logic as the generator
-- (share of viewers who buy and average order by niche, a little noise). Only demo/seed workspaces.
WITH codes AS (
  SELECT d.id,
    'TYSHA-' || CASE
      WHEN b.handle LIKE 'demo\_%' THEN upper(split_part(substr(b.handle, 6), '_', 1)) || coalesce(substring(b.handle FROM '(\d+)$'), '')
      ELSE left(upper(regexp_replace(b.handle, '[^a-zA-Z0-9]', '', 'g')), 12)
    END AS code,
    d.workspace_id
  FROM "deals" d
  JOIN "bloggers" b ON b.id = d.blogger_id
  JOIN "workspaces" w ON w.id = d.workspace_id AND w.kind IN ('demo', 'seed')
  WHERE d.promo_code IS NULL
), numbered AS (
  SELECT id, code || CASE WHEN row_number() OVER (PARTITION BY workspace_id, code ORDER BY id) > 1
    THEN (row_number() OVER (PARTITION BY workspace_id, code ORDER BY id))::text ELSE '' END AS code
  FROM codes
)
UPDATE "deals" d SET "promo_code" = n.code FROM numbered n WHERE d.id = n.id;
--> statement-breakpoint
UPDATE "deals" d SET
  "orders" = x.orders,
  "revenue" = (round(x.orders * x.avg_order * (0.85 + x.r2 * 0.3) / 10) * 10)::int
FROM (
  SELECT d2.id,
    round(d2.views * (CASE b.niche
      WHEN 'beauty' THEN 0.0026 WHEN 'parenting' THEN 0.0024 WHEN 'books' THEN 0.0026 WHEN 'education' THEN 0.002
      WHEN 'food' THEN 0.0016 WHEN 'fitness' THEN 0.0016 WHEN 'travel' THEN 0.0008 WHEN 'tech' THEN 0.001
      WHEN 'finance' THEN 0.0008 WHEN 'gaming' THEN 0.0005 ELSE 0.001 END)
      * (0.4 + ((abs(hashtext(d2.id::text || 'o')) % 1000) / 1000.0) * 1.3))::int AS orders,
    CASE b.niche
      WHEN 'beauty' THEN 780 WHEN 'parenting' THEN 820 WHEN 'books' THEN 520 WHEN 'education' THEN 900 WHEN 'food' THEN 600
      WHEN 'fitness' THEN 850 WHEN 'travel' THEN 950 WHEN 'tech' THEN 1100 WHEN 'finance' THEN 900 WHEN 'gaming' THEN 700 ELSE 700 END AS avg_order,
    (abs(hashtext(d2.id::text || 'r')) % 1000) / 1000.0 AS r2
  FROM "deals" d2
  JOIN "bloggers" b ON b.id = d2.blogger_id
  JOIN "workspaces" w ON w.id = d2.workspace_id AND w.kind IN ('demo', 'seed')
  WHERE d2.views IS NOT NULL AND d2.orders IS NULL AND d2.revenue IS NULL
) x
WHERE d.id = x.id;
