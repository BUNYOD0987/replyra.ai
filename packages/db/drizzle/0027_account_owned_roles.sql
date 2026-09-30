-- Роль admin — у аккаунта, а не у строки email. Переносим существующие записи
-- на user_id; запись без живого аккаунта — ровно та дыра, которую закрываем
-- (права для любого, кто зарегистрируется на освободившийся адрес), её удаляем.
-- Аккаунт моложе самой записи — это повторная регистрация на адрес удалённого
-- админа, а не тот человек, которому выдавали права: его не переносим.
ALTER TABLE "platform_admins" ADD COLUMN "user_id" text;--> statement-breakpoint
UPDATE "platform_admins" SET "user_id" = "user"."id" FROM "user" WHERE lower("user"."email") = "platform_admins"."email" AND "user"."created_at" <= "platform_admins"."created_at";--> statement-breakpoint
DELETE FROM "platform_admins" WHERE "user_id" IS NULL;--> statement-breakpoint
DELETE FROM "platform_admins" a USING "platform_admins" b WHERE a."user_id" = b."user_id" AND a.ctid > b.ctid;--> statement-breakpoint
ALTER TABLE "platform_admins" DROP COLUMN "email";--> statement-breakpoint
ALTER TABLE "platform_admins" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_admins" ADD PRIMARY KEY ("user_id");--> statement-breakpoint
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Обращения удалённых аккаунтов (user_id стал NULL по старому set null) —
-- email и текст людей, которым /data-deletion обещал удаление. Стираем и
-- дальше уносим каскадом.
ALTER TABLE "support_messages" DROP CONSTRAINT "support_messages_user_id_user_id_fk";--> statement-breakpoint
DELETE FROM "support_messages" WHERE "user_id" IS NULL;--> statement-breakpoint
ALTER TABLE "support_messages" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Сведения о продажах переживают удаление аккаунта обезличенными.
ALTER TABLE "payments" DROP CONSTRAINT "payments_workspace_id_workspaces_id_fk";--> statement-breakpoint
ALTER TABLE "plan_requests" DROP CONSTRAINT "plan_requests_workspace_id_workspaces_id_fk";--> statement-breakpoint
ALTER TABLE "plan_requests" DROP CONSTRAINT "plan_requests_user_id_user_id_fk";--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "workspace_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_requests" ALTER COLUMN "workspace_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_requests" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_requests" ADD CONSTRAINT "plan_requests_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_requests" ADD CONSTRAINT "plan_requests_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Тариф выдан из консоли, а не куплен: не считается в «Доход/мес».
ALTER TABLE "subscriptions" ADD COLUMN "manual" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Уже выданные из консоли тарифы: признак восстанавливаем по журналу — ручная,
-- если последним тариф менял admin.plan.change, а не включение по заявке.
-- Онлайн-оплата скрыта, других путей смены тарифа на проде не было.
UPDATE "subscriptions" SET "manual" = true FROM (
  SELECT DISTINCT ON ("workspace_id") "workspace_id", "action" FROM "audit_logs"
  WHERE "action" IN ('admin.plan.change', 'plan_request.activate') AND "workspace_id" IS NOT NULL
  ORDER BY "workspace_id", "created_at" DESC
) AS "last_change"
WHERE "last_change"."workspace_id" = "subscriptions"."workspace_id" AND "last_change"."action" = 'admin.plan.change';
