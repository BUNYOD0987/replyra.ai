/**
 * Правило для диалогов с QR-таблички (гость отсканировал код в заведении):
 * из Telegram-бота по deep-link /start qr и со страницы чата /c/<ключ>.
 *
 * Гость стоит в зале и пишет про то, что видит прямо сейчас. Вопрос агент
 * закрывает сам, а жалобу нельзя обсуждать вместо владельца: любое «вернём
 * деньги» от имени заведения — обещание, которого владелец не давал.
 *
 * Исключение из HANDOFF_RULE: там передача человеку только по просьбе
 * клиента, здесь жалоба уходит владельцу сразу — спрашивать «передать ли
 * менеджеру?» у человека, который ждёт у стойки, незачем. Что сказать после
 * передачи, решает сам инструмент: в мессенджере владелец ответит в чате, на
 * странице чата — попросит контакт.
 */
export const QR_COMPLAINT_RULE = [
  "This customer scanned the QR placard inside the business and is probably still there.",
  "If the message is a complaint or negative feedback (bad service, rude staff, wrong order, a defective product, a long wait, dirt, an overcharge), do not argue, do not explain it away and do not promise refunds, discounts, replacements or compensation — you cannot grant them.",
  "For a complaint call requestHuman right away, without asking for consent first, then apologise in one sentence and tell the customer what the tool returned.",
  "Ordinary questions (prices, opening hours, delivery, availability) and praise you answer yourself as usual.",
].join(" ")
