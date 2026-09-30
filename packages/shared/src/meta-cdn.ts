/**
 * Хосты CDN Meta, с которых воркер скачивает вложения директа Instagram.
 *
 * Одна регулярка на двоих: вебхук (apps/api) пропускает в задачу только такие
 * ссылки, воркер (apps/queue) сверяет с ней каждый редирект при скачивании.
 * Только файловые CDN — не instagram.com: l.instagram.com — открытый
 * редиректор, через него ссылка «с Instagram» уводила бы куда угодно.
 */
export const META_CDN_HOST = /(^|\.)(fbsbx\.com|cdninstagram\.com|fbcdn\.net)$/i
