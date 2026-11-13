-- Лимиты сообщений подняты 13.11.2026 (packages/shared/src/plans.ts): Lite
-- 2 000 → 3 000, Pro 5 000 → 16 000, Business 15 000 → 50 000.
--
-- Квота копируется в подписку при активации, поэтому действующие подписки сами
-- новых лимитов не получат: клиент, оплативший тариф вчера, остался бы со
-- старым числом до следующего продления. Меняем только строки, где стоит
-- прежнее значение тарифа, — квоту, выставленную вручную, не трогаем.
UPDATE "subscriptions" SET "message_quota" = 3000 WHERE "plan" = 'lite' AND "message_quota" = 2000;--> statement-breakpoint
UPDATE "subscriptions" SET "message_quota" = 16000 WHERE "plan" = 'pro' AND "message_quota" = 5000;--> statement-breakpoint
UPDATE "subscriptions" SET "message_quota" = 50000 WHERE "plan" = 'business' AND "message_quota" = 15000;
