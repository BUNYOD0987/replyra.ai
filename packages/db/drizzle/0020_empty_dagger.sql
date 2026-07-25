-- Уникальность диалога: (workspace, agent, channel, external_chat_id).
--
-- До этого find-or-create полагался только на код: SELECT, потом INSERT. При
-- concurrency: 4 два сообщения одного клиента обрабатываются параллельно, оба
-- не находят строку и оба вставляют. Результат — раздвоенная история (агент не
-- помнит, что писали минуту назад) и два лида в CRM на одного человека.
--
-- Перед созданием индекса сливаем уже накопившиеся дубликаты, иначе миграция
-- упадёт на живой базе. Оставляем самый ранний диалог, переносим на него
-- сообщения и прогоны сценариев, остальные удаляем.

WITH ranked AS (
  SELECT id,
         first_value(id) OVER (
           PARTITION BY workspace_id, agent_id, channel, external_chat_id
           ORDER BY started_at, id
         ) AS keep_id
  FROM conversations
  WHERE external_chat_id IS NOT NULL
)
UPDATE messages m
SET conversation_id = r.keep_id
FROM ranked r
WHERE m.conversation_id = r.id AND r.id <> r.keep_id;
--> statement-breakpoint

WITH ranked AS (
  SELECT id,
         first_value(id) OVER (
           PARTITION BY workspace_id, agent_id, channel, external_chat_id
           ORDER BY started_at, id
         ) AS keep_id
  FROM conversations
  WHERE external_chat_id IS NOT NULL
)
UPDATE workflow_runs w
SET conversation_id = r.keep_id
FROM ranked r
WHERE w.conversation_id = r.id AND r.id <> r.keep_id;
--> statement-breakpoint

-- Переносим CRM-привязку на выживший диалог, если она была только у дубля:
-- иначе лид «потеряется» и следующий разговор создаст в CRM второй.
WITH ranked AS (
  SELECT id, crm_lead_id,
         first_value(id) OVER (
           PARTITION BY workspace_id, agent_id, channel, external_chat_id
           ORDER BY started_at, id
         ) AS keep_id
  FROM conversations
  WHERE external_chat_id IS NOT NULL
)
UPDATE conversations c
SET crm_lead_id = r.crm_lead_id
FROM ranked r
WHERE c.id = r.keep_id AND r.id <> r.keep_id AND c.crm_lead_id IS NULL AND r.crm_lead_id IS NOT NULL;
--> statement-breakpoint

WITH ranked AS (
  SELECT id,
         first_value(id) OVER (
           PARTITION BY workspace_id, agent_id, channel, external_chat_id
           ORDER BY started_at, id
         ) AS keep_id
  FROM conversations
  WHERE external_chat_id IS NOT NULL
)
DELETE FROM conversations c
USING ranked r
WHERE c.id = r.id AND r.id <> r.keep_id;
--> statement-breakpoint

CREATE UNIQUE INDEX "conversations_external_unique" ON "conversations" USING btree ("workspace_id","agent_id","channel","external_chat_id") WHERE external_chat_id is not null;
