export {
  buildAgent,
  handedOffIn,
  orderCreatedIn,
  type AgentConfig,
  type AgentUIMessage,
} from "./agents"
export { ORDER_RULE, saveOrder, type OrderDraft } from "./tools/create-order"
export { STOCK_RULE, type StockAnswer, type StockLookup } from "./tools/check-stock"
export {
  getStockLookup,
  summarizeLookup,
  withLookupLog,
  type LookupSummary,
  type StockProvider,
} from "./stock"
export { DEFAULT_MODEL, FALLBACK_MODEL, EMBEDDING_MODEL, modelCallSettings } from "./models"
export {
  outOfHoursRule,
  parseShopHours,
  isShopOpen,
  tashkentTime,
  type ShopHours,
} from "@replyra/shared"
export { buildTools, type ToolConfig } from "./tools"
export {
  agentWebhookTools,
  attachWebhookTools,
  webhookTool,
  type WebhookToolDef,
} from "./tools/webhook"
export { chunkText } from "./chunk"
export { embedTexts, embedQuery } from "./embed"
export { retrieveChunks } from "./rag"
export { buildKnowledgeContext, NO_KNOWLEDGE_DIRECTIVE } from "./knowledge-context"
export { admitsNoAnswer, recordGapIfUnanswered } from "./knowledge-gaps"
export { generateAgentReply, generateGroundedAnswer } from "./generate"
export { understandMedia, type MediaKind, type MediaLang } from "./media"
export {
  defaultAgentSystemPrompt,
  composeSystemPrompt,
  languageRules,
  detectReplyLanguage,
} from "./default-prompt"
export { QR_COMPLAINT_RULE } from "./qr-rule"
export {
  SETUP_BUSINESS_TYPES,
  SETUP_LOCALES,
  SETUP_MAX_ANSWERS,
  SETUP_MAX_ANSWER_CHARS,
  SETUP_MAX_QUESTION_CHARS,
  countAnswers,
  runSetupInterview,
  type SetupBusinessType,
  type SetupDraft,
  type SetupLocale,
  type SetupStep,
  type SetupTurn,
} from "./setup-interview"
export {
  BLOCKED_REPLY,
  CONDUCT_RULE,
  NO_REPLY,
  OPERATOR_WILL_REPLY,
  PERSONAL_ACCOUNT_RULE,
  hasProfanity,
  isNoReply,
} from "./conduct"
// Re-export so consumers without a direct `ai` dep (e.g. apps/queue) can type
// model messages via @replyra/ai.
export type { ModelMessage } from "ai"
