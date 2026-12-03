import path from "node:path";

const crawlerSettleDelay = Number(process.env.CRAWLER_SETTLE_DELAY_MS ?? 3000);
const configuredCrawlerMaxAssetsPerPage = Number(process.env.CRAWLER_MAX_ASSETS_PER_PAGE ?? 500);
const crawlerResourceTimeout = Number(process.env.CRAWLER_RESOURCE_TIMEOUT_MS ?? 300000);
const configuredMaxAssetBytes = Number(process.env.CRAWLER_MAX_ASSET_BYTES ?? 104857600);
const configuredMaxTotalAssetBytes = Number(process.env.CRAWLER_MAX_TOTAL_ASSET_BYTES ?? 1073741824);
const configuredAssetRetries = Number(process.env.CRAWLER_ASSET_RETRIES ?? 2);

function resolveFromWorkspace(relativePath: string): string {
  const cwd = process.cwd();
  const workspaceRoot = /[\\/]apps[\\/]api$/.test(cwd) ? path.resolve(cwd, "../..") : cwd;
  return path.resolve(workspaceRoot, relativePath);
}

export const config = {
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 8787),
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  databasePath: process.env.DATABASE_PATH
    ? path.resolve(process.env.DATABASE_PATH)
    : resolveFromWorkspace("apps/api/data/scrawler.db"),
  logLevel: process.env.LOG_LEVEL ?? "info",
  crawlerMaxConcurrent: Number(process.env.CRAWLER_MAX_CONCURRENT ?? 2),
  crawlerMaxPages: Number(process.env.CRAWLER_MAX_PAGES ?? 25),
  crawlerTimeoutMs: Number(process.env.CRAWLER_TIMEOUT_MS ?? 90000),
  crawlerMaxAssetsPerPage: Number.isSafeInteger(configuredCrawlerMaxAssetsPerPage) && configuredCrawlerMaxAssetsPerPage > 0
    ? Math.min(configuredCrawlerMaxAssetsPerPage, 10000)
    : 500,
  crawlerResourceTimeoutMs: Number.isSafeInteger(crawlerResourceTimeout) && crawlerResourceTimeout > 0
    ? Math.min(crawlerResourceTimeout, 1800000)
    : 300000,
  crawlerMaxAssetBytes: Number.isSafeInteger(configuredMaxAssetBytes) && configuredMaxAssetBytes > 0
    ? Math.min(configuredMaxAssetBytes, 1073741824)
    : 104857600,
  crawlerMaxTotalAssetBytes: Number.isSafeInteger(configuredMaxTotalAssetBytes) && configuredMaxTotalAssetBytes > 0
    ? Math.min(configuredMaxTotalAssetBytes, 10737418240)
    : 1073741824,
  crawlerAssetRetries: Number.isSafeInteger(configuredAssetRetries) && configuredAssetRetries >= 0
    ? Math.min(configuredAssetRetries, 5)
    : 2,
  crawlerSettleDelayMs: Number.isFinite(crawlerSettleDelay)
    ? Math.max(0, Math.min(crawlerSettleDelay, 10000))
    : 3000,
  artifactsPath: process.env.ARTIFACTS_PATH
    ? path.resolve(process.env.ARTIFACTS_PATH)
    : resolveFromWorkspace("apps/api/data/artifacts"),
  aiProvider: process.env.AI_PROVIDER === "openai-compatible" ? "openai-compatible" as const : "disabled" as const,
  aiApiKey: process.env.AI_API_KEY ?? "",
  aiBaseUrl: process.env.AI_BASE_URL ?? "",
  aiModel: process.env.AI_MODEL ?? "",
  aiProjectBudgetTokens: Number(process.env.AI_PROJECT_BUDGET_TOKENS ?? 100000)
};
