-- The CRM log spoke in the feminine ("Написала: …") and the demo notes assumed the blogger's gender
-- ("Відповіла", "Написав", "Відмовився"). Rewrite them neutrally in demo/seed workspaces only.
UPDATE "contact_log" c SET "summary" = CASE
    WHEN c."summary" LIKE 'Написала: %' THEN 'Надіслано: ' || substr(c."summary", 11)
    ELSE replace(replace(replace(replace(replace(c."summary",
      'Відповіла на лист: цікаво, просить бриф і орієнтовний бюджет.', 'Відповідь на лист: цікаво, просять бриф і орієнтовний бюджет.'),
      'Написав у Telegram: готовий обговорити, питає про дедлайн.', 'Відповідь у Telegram: готові обговорити, питають про дедлайн.'),
      'Короткий дзвінок: подобається продукт, хоче спершу спробувати.', 'Короткий дзвінок: продукт подобається, спершу хочуть спробувати.'),
      'Пост опубліковано, блогер скинув скрін охоплень.', 'Пост опубліковано, отримали скрін охоплень.'),
      'Відмовився: календар зайнятий до весни.', 'Відмова: календар зайнятий до весни.')
  END
FROM "bloggers" b
JOIN "workspaces" w ON w.id = b.workspace_id AND w.kind IN ('demo', 'seed')
WHERE c.blogger_id = b.id
  AND (c."summary" LIKE 'Написала: %' OR c."summary" LIKE 'Відповіла на лист%' OR c."summary" LIKE 'Написав у Telegram%'
    OR c."summary" LIKE 'Короткий дзвінок: подобається%' OR c."summary" LIKE '%блогер скинув%' OR c."summary" LIKE 'Відмовився:%');
