CREATE TABLE "api_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	-- Показное имя, даёт владелец («Бот для клиента Х»).
	"name" text NOT NULL,
	-- SHA-256 от полного ключа. Ключ показывается один раз при создании,
	-- потом сверяем только хэш.
	"key_hash" text NOT NULL UNIQUE,
	-- Первые символы ключа для списка («rra_ab…»), чтобы отличать ключи.
	"key_prefix" text NOT NULL,
	"last_used_at" timestamp with time zone,
	-- Отозванный ключ остаётся в списке серым: владелец видит, что удалил.
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "api_keys_workspace_idx" ON "api_keys" USING btree ("workspace_id");
