-- Demo bloggers with male first names got female adjective surnames ("Максим Прикладна").
-- Make the surname agree: -на → -ний, -ва → -вий. Only demo/seed workspaces; surnames in -енко are left as they are.
UPDATE "bloggers" b SET
  "name" = regexp_replace(b."name", '(н|в)а$', '\1ий')
FROM "workspaces" w
WHERE b."workspace_id" = w."id" AND w."kind" IN ('demo', 'seed')
  AND split_part(b."name", ' ', 1) IN ('Максим', 'Тарас', 'Андрій', 'Дмитро', 'Віктор', 'Ігор', 'Роман', 'Богдан', 'Олег', 'Назар', 'Остап', 'Сергій', 'Павло')
  AND b."name" ~ ' (Прикладна|Умовна|Зразкова|Пробна|Фіктивна|Синтетична|Модельна|Макетна|Чернеткова)$';
