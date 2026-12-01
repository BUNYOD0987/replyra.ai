import { db, schema } from "@replyra/db"
import { lt } from "drizzle-orm"
import { tashkentDay } from "./status-monitor"

/**
 * Сколько держим записи об ошибках платформы.
 *
 * Меньше двух недель — теряется контекст сбоя, который повторяется раз в
 * несколько дней. Больше квартала — таблица растёт без пользы: старая ошибка
 * либо давно починена, либо повторилась и лежит свежей копией.
 */
export const ERROR_RETENTION_DAYS = 30

/**
 * Чистка platform_errors.
 *
 * Таблицу наполняют оба процесса — API из своего onError и воркер из
 * обработчика `failed`, — и до сих пор её ничто не чистило. Сейчас она пуста,
 * поэтому проблемы не видно; проявит её первый же поток сбоев, а разгребать
 * выросшую таблицу под нагрузкой хуже, чем не дать ей вырасти.
 *
 * Никогда не бросает: чистка — обслуживание, а не работа. Если она упадёт,
 * задача обслуживания не должна помечаться провалившейся и дописывать запись
 * в те самые platform_errors, засоряя их собой же.
 */
export async function pruneOldErrors(): Promise<number> {
  try {
    const cutoff = new Date(Date.now() - ERROR_RETENTION_DAYS * 24 * 3600 * 1000)
    const res = await db
      .delete(schema.platformErrors)
      .where(lt(schema.platformErrors.createdAt, cutoff))
    // postgres-js возвращает МАССИВ со свойством count, а не { rowCount }.
    // Сначала было написано rowCount — удаление при этом работало, но счётчик
    // всегда был 0, и строка в логе не печаталась никогда: задача обслуживания
    // молча делала своё дело и не оставляла следа. rowCount оставлен запасным
    // вариантом на случай смены драйвера.
    const r = res as unknown as { count?: number; rowCount?: number }
    return r.count ?? r.rowCount ?? 0
  } catch (e) {
    console.error("[queue] чистка platform_errors не удалась:", e)
    return 0
  }
}

/**
 * Чистка журнала проверок склада (stock_lookups).
 *
 * Строка пишется на каждый вопрос клиента о товаре; сводки на странице
 * «Склад» смотрят не дальше STOCK_LOOKUP_RETENTION_DAYS, поэтому всё старше —
 * мёртвый груз. Как и чистка ошибок, никогда не бросает.
 */
/**
 * Чистка дневного журнала аптайма (status_daily).
 *
 * Страница статуса рисует полосы ровно за STATUS_RETENTION_DAYS, всё старше —
 * мёртвый груз. Одна строка в сутки, так что чистка скорее гигиена, чем
 * необходимость; как и остальные, никогда не бросает.
 */
export async function pruneOldStatusDays(): Promise<number> {
  try {
    const cutoff = tashkentDay(Date.now() - schema.STATUS_RETENTION_DAYS * 24 * 3600_000)
    const res = await db.delete(schema.statusDaily).where(lt(schema.statusDaily.day, cutoff))
    const r = res as unknown as { count?: number; rowCount?: number }
    return r.count ?? r.rowCount ?? 0
  } catch (e) {
    console.error("[queue] чистка status_daily не удалась:", e)
    return 0
  }
}

export async function pruneOldStockLookups(): Promise<number> {
  try {
    const cutoff = new Date(Date.now() - schema.STOCK_LOOKUP_RETENTION_DAYS * 24 * 3600 * 1000)
    const res = await db
      .delete(schema.stockLookups)
      .where(lt(schema.stockLookups.createdAt, cutoff))
    const r = res as unknown as { count?: number; rowCount?: number }
    return r.count ?? r.rowCount ?? 0
  } catch (e) {
    console.error("[queue] чистка stock_lookups не удалась:", e)
    return 0
  }
}
