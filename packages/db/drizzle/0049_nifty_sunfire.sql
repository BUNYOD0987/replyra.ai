CREATE TABLE "status_daily" (
	"day" date PRIMARY KEY NOT NULL,
	"web_ok" integer DEFAULT 0 NOT NULL,
	"web_fail" integer DEFAULT 0 NOT NULL,
	"api_ok" integer DEFAULT 0 NOT NULL,
	"api_fail" integer DEFAULT 0 NOT NULL,
	"db_ok" integer DEFAULT 0 NOT NULL,
	"db_fail" integer DEFAULT 0 NOT NULL,
	"widget_ok" integer DEFAULT 0 NOT NULL,
	"widget_fail" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
