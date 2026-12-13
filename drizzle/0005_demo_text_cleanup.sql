-- Demo sandboxes created before 2026-12-13 still carry the old demo wording in their letters.
-- Only demo/seed workspaces are touched; a real team's letters are never rewritten.
UPDATE "messages" m SET
  "subject" = replace(m."subject", ' (вигаданий демо-бренд)', ''),
  "body" = replace(replace(replace(m."body", ' (вигаданий демо-бренд)', ''), 'Мене звати Аня,', 'Мене звати Ліна,'), 'Я Аня з ', 'Я Ліна з ')
FROM "workspaces" w
WHERE m."workspace_id" = w."id" AND w."kind" IN ('demo', 'seed')
  AND (m."body" LIKE '%вигаданий демо-бренд%' OR m."subject" LIKE '%вигаданий демо-бренд%' OR m."body" LIKE '%Аня%');
--> statement-breakpoint
UPDATE "templates" t SET
  "subject" = replace(t."subject", ' (вигаданий демо-бренд)', ''),
  "body" = replace(replace(t."body", 'Мене звати Аня,', 'Мене звати Ліна,'), 'Я Аня з ', 'Я Ліна з ')
FROM "workspaces" w
WHERE t."workspace_id" = w."id" AND w."kind" IN ('demo', 'seed') AND (t."body" LIKE '%Аня%' OR t."subject" LIKE '%вигаданий демо-бренд%');
