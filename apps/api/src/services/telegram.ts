import { and, eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import type { TelegramBot } from "@replyra/db/schema";
import {
  decryptSecret,
  encryptSecret,
  generateWebhookSecret,
} from "@replyra/shared";

const API_PUBLIC_URL = process.env.API_PUBLIC_URL ?? "http://localhost:3011";

export class TelegramError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = "TelegramError";
  }
}

/**
 * Validate the token via getMe, store it encrypted, and register the Telegram
 * webhook (with a secret token). Returns the created bot row.
 */
export async function connectBot(
  workspaceId: string,
  agentId: string | null,
  token: string,
): Promise<TelegramBot> {
  const me = await fetch(`https://api.telegram.org/bot${token}/getMe`)
    .then((r) => r.json())
    .catch(() => ({ ok: false }));
  if (!me.ok) throw new TelegramError("invalid_token");
  const username: string = me.result.username;

  const webhookSecret = generateWebhookSecret();
  const [row] = await db
    .insert(schema.telegramBots)
    .values({
      workspaceId,
      agentId,
      botTokenEncrypted: encryptSecret(token),
      botUsername: username,
      webhookSecret,
      status: "active",
    })
    .returning();

  const url = `${API_PUBLIC_URL}/telegram/webhook/${row.id}`;
  const set = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url,
      secret_token: webhookSecret,
      allowed_updates: ["message"],
    }),
  })
    .then((r) => r.json())
    .catch(() => ({ ok: false }));
  if (!set.ok) throw new TelegramError("setwebhook_failed");

  return row;
}

export async function listBots(workspaceId: string): Promise<TelegramBot[]> {
  return db
    .select()
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.workspaceId, workspaceId));
}

export async function getBotRecord(botId: string): Promise<TelegramBot | null> {
  const rows = await db
    .select()
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.id, botId))
    .limit(1);
  return rows[0] ?? null;
}

export async function deleteBot(
  workspaceId: string,
  botId: string,
): Promise<void> {
  const [row] = await db
    .select()
    .from(schema.telegramBots)
    .where(
      and(
        eq(schema.telegramBots.id, botId),
        eq(schema.telegramBots.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  if (!row) return;
  const token = decryptSecret(row.botTokenEncrypted);
  // Best-effort: webhook removal must not block bot deletion, but a silent
  // failure leaves Telegram POSTing to a dangling webhook URL — record it.
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/deleteWebhook`,
    );
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error_code?: number;
      description?: string;
    } | null;
    if (!res.ok || !body?.ok) {
      // Never log the raw body/error — the bot token is in the request URL and
      // can surface in error objects. Log only Telegram's own status fields.
      console.error(
        "[telegram] deleteWebhook failed for bot",
        botId,
        res.status,
        body?.error_code ?? null,
        body?.description ?? null,
      );
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message.split(token).join("[REDACTED]") : "unknown error";
    console.error(
      "[telegram] deleteWebhook failed for bot",
      botId,
      err instanceof Error ? err.name : "unknown",
      message,
    );
  }
  await db
    .delete(schema.telegramBots)
    .where(
      and(
        eq(schema.telegramBots.id, botId),
        eq(schema.telegramBots.workspaceId, workspaceId),
      ),
    );
}
