/**
 * «Ждёт человека» — одно правило для бейджа в меню, фильтра «Ждут вас» и
 * карточки «Нужно ваше внимание» на панели.
 *
 * Диалог у человека (handoff), а человек в нём ещё не ответил. Раньше
 * требовалось, чтобы последнее слово было за клиентом, — но передача человеку
 * сама кончается репликой бота («передаю менеджеру», «оставьте телефон»), и
 * такой диалог нигде не всплывал: панель писала «Всё спокойно», пока клиент
 * ждал. Одного handoff тоже мало — он остаётся и после ответа оператора.
 */
export function waitsForHuman(c: {
  status: string
  lastRole: string | null
  lastOperator?: boolean
}): boolean {
  if (c.status !== "handoff") return false
  // Сайт и API выкатываются раздельно: у API без поля lastOperator — прежнее
  // правило, а не «ждут все переданные».
  return c.lastOperator === undefined ? c.lastRole === "user" : !c.lastOperator
}

/**
 * Можно ли ответить клиенту прямо из кабинета. Посетитель сайта (widget) и
 * песочница (web) живут, только пока открыта их страница: обратного адреса у
 * них нет, и API на ответ оператора туда отвечает channel_not_reachable.
 */
export function canReplyFromCabinet(channel: string): boolean {
  return channel !== "widget" && channel !== "web"
}
