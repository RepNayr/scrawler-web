import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { chromium, type Browser, type Page } from "playwright";
import type { Database } from "./database.js";
import { config } from "./config.js";
import { assertPublicHttpUrl } from "./url-safety.js";
import { crawlAssetPath, crawlPageKey, crawlSourcePath } from "./crawl-archive.js";

const LOAD_STATE_TIMEOUT_MS = 5_000;
const LOADER_SETTLE_TIMEOUT_MS = 15_000;
const MAX_INLINE_TEXT_ASSET_BYTES = 50 * 1024 * 1024;
const ASSET_EXTENSIONS = /^(?:avif|jxl|apng|webp|png|jpe?g|gif|svgz?|ico|woff2?|ttf|otf|eot|css|m?js|map|wasm|json|webmanifest|mp4|m4v|mov|webm|mkv|avi|ogv|mp3|m4a|aac|wav|ogg|opus|flac|midi?|aiff|m3u8|mpd|m4s|ts|glb|gltf|bin|obj|mtl|fbx|stl|usdz|ktx2?|basis|hdr|exr|pdf|xml|txt|lottie|dae|3ds|ply)$/i;
const ASSET_REFERENCE_PATTERN = /(["'`])((?:(?:https?:)?\/\/[^"'`\s\\]+|\/[^"'`\s\\]+|\.\.?\/[^"'`\s\\]+)\.(?:avif|jxl|apng|webp|png|jpe?g|gif|svgz?|ico|woff2?|ttf|otf|eot|css|m?js|map|wasm|json|webmanifest|mp4|m4v|mov|webm|mkv|avi|ogv|mp3|m4a|aac|wav|ogg|opus|flac|midi?|aiff|m3u8|mpd|m4s|ts|glb|gltf|bin|obj|mtl|fbx|stl|usdz|ktx2?|basis|hdr|exr|pdf|xml|txt|lottie|dae|3ds|ply)(?:[?#][^"'`\s\\]*)?)\1/gi;

function pageFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Page crawl failed";
  return message
    .replace(/(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/g, "$1")
    .slice(0, 1000);
}

const JAVASCRIPT_TYPES = new Set([
  "text/javascript",
  "application/javascript",
  "application/x-javascript",
  "text/ecmascript",
  "application/ecmascript"
]);

export function extractResourceReferences(body: string, contentType: string, baseUrl: string): string[] {
  const type = contentType.split(";")[0].trim().toLowerCase();
  const references = new Set<string>();
  const add = (reference: string) => {
    const value = reference.trim();
    if (!value || value.startsWith("#") || /\$[A-Za-z][\w-]*\$/.test(value)) return;
    try {
      const url = new URL(value, baseUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      url.hash = "";
      references.add(url.toString());
    } catch {
      return;
    }
  };

  if (type === "text/css" || /\.css(?:$|[?#])/i.test(baseUrl)) {
    for (const match of body.matchAll(/url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/gi)) {
      add(match[2] ?? match[3] ?? "");
    }
    for (const match of body.matchAll(/@import\s+(?:url\(\s*)?(["'])(.*?)\1/gi)) add(match[2]);
    for (const match of body.matchAll(ASSET_REFERENCE_PATTERN)) add(match[2]);
  }

  if (JAVASCRIPT_TYPES.has(type) || /\.(?:m?js)(?:$|[?#])/i.test(baseUrl)) {
    const importPattern = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s*)?(["'])([^"']+)\1|\bimport\s*\(\s*(["'])([^"']+)\3\s*\)|\bnew\s+URL\(\s*(["'])([^"']+)\5\s*,\s*import\.meta\.url\s*\)/g;
    for (const match of body.matchAll(importPattern)) add(match[2] ?? match[4] ?? match[6] ?? "");
    for (const match of body.matchAll(/[#@]\s*sourceMappingURL\s*=\s*([^\s*]+)/g)) add(match[1]);
    for (const match of body.matchAll(ASSET_REFERENCE_PATTERN)) add(match[2]);
  }

  if (type === "application/json" || type.endsWith("+json") || /\.json(?:$|[?#])/i.test(baseUrl)) {
    for (const match of body.matchAll(ASSET_REFERENCE_PATTERN)) add(match[2]);
  }

  if (type === "image/svg+xml" || /\.svgz?(?:$|[?#])/i.test(baseUrl)) {
    for (const match of body.matchAll(/<(?:image|use|feImage|script)\b[^>]*(?:href|xlink:href)\s*=\s*(["'])(.*?)\1/gi)) add(match[2]);
    for (const match of body.matchAll(/url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/gi)) add(match[2] ?? match[3] ?? "");
  }
  if (
    type === "application/vnd.apple.mpegurl" ||
    type === "application/x-mpegurl" ||
    /\.m3u8(?:$|[?#])/i.test(baseUrl)
  ) {
    for (const line of body.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith("#")) add(trimmed);
      for (const match of trimmed.matchAll(/\bURI=(["'])(.*?)\1/gi)) add(match[2]);
    }
  }

  if (type === "application/dash+xml" || /\.mpd(?:$|[?#])/i.test(baseUrl)) {
    for (const match of body.matchAll(/<(?:BaseURL)\b[^>]*>([\s\S]*?)<\/BaseURL\s*>/gi)) add(match[1]);
    for (const match of body.matchAll(/\b(?:media|sourceURL)\s*=\s*(["'])(.*?)\1/gi)) add(match[2]);
  }

  return [...references];
}

function isStaticResource(contentType: string, url: URL): boolean {
  const type = contentType.split(";")[0].trim().toLowerCase();
  const extension = path.extname(url.pathname).slice(1).toLowerCase();
  return /^(image|font|audio|video)\//.test(type) ||
    [
      "text/css",
      "text/javascript",
      "application/javascript",
      "application/x-javascript",
      "text/ecmascript",
      "application/ecmascript",
      "application/wasm",
      "application/font-woff",
      "application/x-font-ttf",
      "application/vnd.apple.mpegurl",
      "application/x-mpegurl",
      "application/dash+xml",
      "model/gltf+json",
      "model/gltf-binary"
    ].includes(type) ||
    ASSET_EXTENSIONS.test(extension);
}

export class Crawler {
  private browser: Browser | null = null;
  private readonly cancelled = new Set<string>();

  cancel(runId: string): void {
    this.cancelled.add(runId);
  }

  private resolveChromiumExecutable(): string | undefined {
    const configured = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
    if (configured && fs.existsSync(configured)) return configured;
    const candidates = fs.existsSync(path.join(os.homedir(), "AppData", "Local", "ms-playwright"))
      ? fs.readdirSync(path.join(os.homedir(), "AppData", "Local", "ms-playwright"))
      : [];
    for (const directory of candidates.sort().reverse()) {
      if (!directory.startsWith("chromium-")) continue;
      const executable = path.join(os.homedir(), "AppData", "Local", "ms-playwright", directory, "chrome-win64", "chrome.exe");
      if (fs.existsSync(executable)) return executable;
    }
    return undefined;
  }

  async run(database: Database, projectId: string, runId: string, targetUrl: string, maxPages: number, maxDepth: number): Promise<void> {
    fs.mkdirSync(config.artifactsPath, { recursive: true });
    database.updateCrawlRun(runId, { status: "running", startedAt: new Date().toISOString(), error: null });

    let browser: Browser | null = null;
    try {
      const start = await assertPublicHttpUrl(targetUrl);
      const origin = start.origin;
      browser = await chromium.launch({
        headless: true,
        executablePath: this.resolveChromiumExecutable()
      });
      this.browser = browser;
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        acceptDownloads: false,
        javaScriptEnabled: true
      });
      await context.route("**/*", async (route) => {
        const requestUrl = route.request().url();
        try {
          await assertPublicHttpUrl(requestUrl);
          if (route.request().isNavigationRequest() &&
            route.request().frame().parentFrame() === null &&
            new URL(requestUrl).origin !== origin) {
            await route.abort("blockedbyclient");
            return;
          }
          await route.continue();
        } catch {
          await route.abort("blockedbyclient");
        }
      });

      const queue: Array<{ url: string; depth: number }> = [];
      const robotsDisallows = await this.loadRobots(start);
      const sitemapUrls = await this.loadSitemapUrls(start);
      queue.push({ url: start.toString(), depth: 0 });
      for (const sitemapUrl of sitemapUrls.slice(0, maxPages)) {
        queue.push({ url: sitemapUrl, depth: 1 });
      }
      const visited = new Set<string>();
      let pagesCrawled = 0;

      while (queue.length > 0 && pagesCrawled < maxPages && !this.cancelled.has(runId)) {
        const item = queue.shift()!;
        const normalized = this.normalizeUrl(item.url);
        if (!normalized || visited.has(normalized) || item.depth > maxDepth) continue;
        visited.add(normalized);

        const page = await context.newPage();
        const observedResourceUrls = new Set<string>();
        page.on("requestfinished", (request) => {
          if (request.isNavigationRequest()) return;
          const resourceUrl = request.url();
          if (resourceUrl.startsWith("http://") || resourceUrl.startsWith("https://")) {
            observedResourceUrls.add(resourceUrl);
          }
        });
        try {
          const target = await assertPublicHttpUrl(normalized);
          if (target.origin !== origin) continue;
          if (this.isRobotsBlocked(target.pathname, robotsDisallows)) continue;
          const response = await page.goto(target.toString(), {
            waitUntil: "commit",
            timeout: config.crawlerTimeoutMs
          });
          const finalTarget = await assertPublicHttpUrl(page.url());
          if (finalTarget.origin !== origin) throw new Error("CROSS_ORIGIN_PAGE_REDIRECT_BLOCKED");
          const pageUrl = finalTarget.toString();
          const pageKey = crawlPageKey(pageUrl);
          await this.waitForPageSettle(page);
          await this.scrollForLazyResources(page);
          await this.waitForOptionalLoadState(page, "networkidle", 2_500);
          await page.waitForTimeout(config.crawlerSettleDelayMs);

          const html = await page.content();
          const title = await page.title();
          const responseContentType = response?.headers()["content-type"] ?? "";
          if (response && /^(text\/html|application\/xhtml\+xml)(?:;|$)/i.test(responseContentType)) {
            const sourceHtml = await response.text();
            if (Buffer.byteLength(sourceHtml) <= 10 * 1024 * 1024) {
              fs.writeFileSync(crawlSourcePath(config.artifactsPath, runId, pageKey), sourceHtml, "utf8");
            }
          }
          const resourceUrls = await page.evaluate(() => ({
            stylesheets: Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]'))
              .map((element) => element.href),
            preloads: Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="preload"][href], link[rel~="modulepreload"][href], link[rel~="icon"][href]'))
              .map((element) => element.href),
            scripts: Array.from(document.querySelectorAll<HTMLScriptElement>("script[src]"))
              .map((element) => element.src),
            assets: Array.from(document.querySelectorAll<HTMLElement>(
              "img[src], img[srcset], source[src], source[srcset], [data-src], [data-lazy-src], [data-original], [data-srcset], [data-lazy-srcset], [data-background], [data-bg], [data-poster]"
            ))
              .flatMap((element) => {
                const values = [
                  element.getAttribute("src"),
                  element.getAttribute("data-src"),
                  element.getAttribute("data-lazy-src"),
                  element.getAttribute("data-original"),
                  element.getAttribute("data-background"),
                  element.getAttribute("data-bg"),
                  element.getAttribute("data-poster")
                ].filter((value): value is string => Boolean(value));
                const srcsets = [
                  element.getAttribute("srcset"),
                  element.getAttribute("data-srcset"),
                  element.getAttribute("data-lazy-srcset")
                ].filter((value): value is string => Boolean(value))
                  .flatMap((value) => value.split(",").map((entry) => entry.trim().split(/\s+/)[0]).filter(Boolean));
                return [...values, ...srcsets].flatMap((value) => {
                  try {
                    return [new URL(value, document.baseURI).toString()];
                  } catch {
                    return [];
                  }
                });
              }),
            media: Array.from(document.querySelectorAll("video[src], audio[src], video[poster], source[src], track[src]"))
              .flatMap((element) => {
                if (element instanceof HTMLVideoElement) return [element.currentSrc, element.src, element.poster].filter(Boolean);
                if (element instanceof HTMLAudioElement) return [element.currentSrc, element.src].filter(Boolean);
                return [(element as HTMLSourceElement | HTMLTrackElement).src].filter(Boolean);
              }),
            resources: performance.getEntriesByType("resource").map((entry) => entry.name),
            inlineCss: [
              ...Array.from(document.querySelectorAll("style")).map((element) => element.textContent ?? ""),
              ...Array.from(document.querySelectorAll<HTMLElement>("[style]"))
                .map((element) => element.getAttribute("style") ?? "")
            ]
          }));
          const extractedCss = await page.evaluate(() => {
            const values: string[] = [];
            for (const sheet of Array.from(document.styleSheets)) {
              try {
                for (const rule of Array.from(sheet.cssRules)) values.push(rule.cssText);
              } catch {
                // Cross-origin or inaccessible stylesheet rules are omitted.
              }
            }
            return values;
          });
          const discoveredAssets = Array.from(new Set([
            ...resourceUrls.stylesheets,
            ...resourceUrls.preloads,
            ...resourceUrls.scripts,
            ...resourceUrls.media,
            ...resourceUrls.assets,
            ...resourceUrls.resources,
            ...observedResourceUrls,
            ...resourceUrls.inlineCss.flatMap((css) => extractResourceReferences(css, "text/css", pageUrl)),
            ...extractedCss.flatMap((css) => extractResourceReferences(css, "text/css", pageUrl))
          ])).filter((resourceUrl) => {
            try {
              const protocol = new URL(resourceUrl).protocol;
              return protocol === "http:" || protocol === "https:";
            } catch {
              return false;
            }
          }).slice(0, config.crawlerMaxAssetsPerPage);
          const downloaded = await this.downloadAssets(
            runId,
            pageKey,
            discoveredAssets
          );
          const screenshotName = `${runId}-${pageKey}.png`;
          const screenshotPath = path.join(config.artifactsPath, screenshotName);
          const domSnapshotName = `${runId}-${pageKey}.html`;
          const domSnapshotPath = path.join(config.artifactsPath, domSnapshotName);
          fs.writeFileSync(domSnapshotPath, html, "utf8");
          await page.screenshot({ path: screenshotPath, fullPage: false, timeout: config.crawlerTimeoutMs });

          database.addCrawledPage({
            runId,
            url: pageUrl,
            title: title || "(untitled)",
            statusCode: response?.status() ?? null,
            crawlError: null,
            depth: item.depth,
            htmlBytes: Buffer.byteLength(html),
            screenshotPath,
            domSnapshotPath,
            stylesheetUrls: resourceUrls.stylesheets,
            scriptUrls: resourceUrls.scripts,
            assetUrls: downloaded.assetUrls,
            extractedCss: [...resourceUrls.inlineCss, ...extractedCss],
            downloadedAssets: downloaded.count,
            crawledAt: new Date().toISOString()
          });
          pagesCrawled++;
          database.updateCrawlRun(runId, { pagesCrawled });

          if (item.depth < maxDepth) {
            const links = await page.locator("a[href]").evaluateAll((elements) =>
              elements.map((element) => (element as HTMLAnchorElement).href)
            );
            for (const link of links.slice(0, 50)) {
              try {
                const candidate = await assertPublicHttpUrl(link);
                if (candidate.origin === origin) {
                  queue.push({ url: this.normalizeUrl(candidate.toString()) ?? candidate.toString(), depth: item.depth + 1 });
                }
              } catch {
                // Ignore unsafe, malformed, and private-network destinations.
              }
            }
          }
        } catch (error) {
          const message = pageFailureMessage(error);
          console.warn(`Failed to crawl page ${new URL(normalized).pathname}: ${message}`);
          database.addCrawledPage({
            runId,
            url: normalized,
            title: "(crawl failed)",
            statusCode: null,
            crawlError: message,
            depth: item.depth,
            htmlBytes: 0,
            screenshotPath: null,
            domSnapshotPath: null,
            stylesheetUrls: [],
            scriptUrls: [],
            assetUrls: [],
            extractedCss: [],
            downloadedAssets: 0,
            crawledAt: new Date().toISOString()
          });
        } finally {
          await page.close();
        }
      }

      await context.close();
      if (this.cancelled.has(runId)) {
        database.updateCrawlRun(runId, { status: "cancelled", completedAt: new Date().toISOString(), pagesCrawled });
      } else {
        database.updateCrawlRun(runId, { status: "completed", completedAt: new Date().toISOString(), pagesCrawled });
      }
      this.cancelled.delete(runId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Crawl failed";
      database.updateCrawlRun(runId, { status: "failed", completedAt: new Date().toISOString(), error: message, pagesCrawled: 0 });
    } finally {
      if (browser) await browser.close();
      this.browser = null;
    }
  }

  private normalizeUrl(input: string): string | null {
    try {
      const url = new URL(input);
      url.hash = "";
      if (!["http:", "https:"].includes(url.protocol)) return null;
      return url.toString();
    } catch {
      return null;
    }
  }

  private async loadRobots(origin: URL): Promise<string[]> {
    try {
      const robotsUrl = new URL("/robots.txt", origin);
      await assertPublicHttpUrl(robotsUrl.toString());
      const response = await fetch(robotsUrl, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) return [];
      const text = await response.text();
      let applies = false;
      const disallows: string[] = [];
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.split("#")[0].trim();
        const separator = line.indexOf(":");
        if (separator < 0) continue;
        const key = line.slice(0, separator).trim().toLowerCase();
        const value = line.slice(separator + 1).trim();
        if (key === "user-agent") {
          applies = value === "*";
        } else if (applies && key === "disallow" && value) {
          disallows.push(value);
        }
      }
      return disallows;
    } catch {
      return [];
    }
  }

  private isRobotsBlocked(pathname: string, disallows: string[]): boolean {
    return disallows.some((rule) => pathname.startsWith(rule));
  }

  private async waitForPageSettle(page: Page): Promise<void> {
    await this.waitForOptionalLoadState(page, "load", LOAD_STATE_TIMEOUT_MS);
    await this.waitForOptionalLoadState(page, "networkidle", LOAD_STATE_TIMEOUT_MS);
    try {
      await page.waitForFunction(() => {
        const selectors = [
          "[id*='loader' i]",
          "[class*='loader' i]",
          "[id*='loading' i]",
          "[class*='loading' i]",
          "[role='status']",
          "[role='progressbar']"
        ].join(",");
        return !Array.from(document.querySelectorAll<HTMLElement>(selectors)).some((element) => {
          if (element.getAttribute("role") === "status" && !/\b(loading|starting|preparing)\b/i.test(element.textContent ?? "")) {
            return false;
          }
          const style = window.getComputedStyle(element);
          const bounds = element.getBoundingClientRect();
          return style.display !== "none" && style.visibility !== "hidden" &&
            Number(style.opacity) > 0 && bounds.width > 0 && bounds.height > 0;
        });
      }, undefined, { timeout: LOADER_SETTLE_TIMEOUT_MS });
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "TimeoutError") throw error;
    }
  }

  private async waitForOptionalLoadState(page: Page, state: "load" | "networkidle", timeout: number): Promise<void> {
    try {
      await page.waitForLoadState(state, { timeout });
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "TimeoutError") throw error;
    }
  }

  private async scrollForLazyResources(page: Page): Promise<void> {
    await page.evaluate(async () => {
      const step = Math.max(window.innerHeight * 0.8, 400);
      const end = Math.min(document.documentElement.scrollHeight, step * 8);
      for (let position = 0; position < end; position += step) {
        window.scrollTo(0, position);
        await new Promise((resolve) => window.setTimeout(resolve, 150));
      }
      window.scrollTo(0, 0);
    });
  }

  private async fetchPublicResource(input: URL): Promise<Response> {
    let target = input;
    for (let redirects = 0; redirects <= 5; redirects++) {
      await assertPublicHttpUrl(target.toString());
      const response = await fetch(target, {
        redirect: "manual",
        signal: AbortSignal.timeout(config.crawlerResourceTimeoutMs)
      });
      if (response.status < 300 || response.status >= 400) return response;
      const location = response.headers.get("location");
      if (!location) return response;
      await response.body?.cancel();
      target = new URL(location, target);
    }
    throw new Error("TOO_MANY_RESOURCE_REDIRECTS");
  }

  private async loadSitemapUrls(origin: URL): Promise<string[]> {
    try {
      const candidates = [new URL("/sitemap.xml", origin)];
      const robotsText = await (await fetch(new URL("/robots.txt", origin), {
        signal: AbortSignal.timeout(10_000)
      })).text().catch(() => "");
      for (const line of robotsText.split(/\r?\n/)) {
        const match = /^sitemap:\s*(.+)$/i.exec(line.trim());
        if (match?.[1]) candidates.push(new URL(match[1]));
      }
      const urls = new Set<string>();
      for (const sitemapUrl of candidates) {
        await assertPublicHttpUrl(sitemapUrl.toString());
        const response = await fetch(sitemapUrl, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok) continue;
        const text = await response.text();
        for (const match of text.matchAll(/<loc>([^<]+)<\/loc>/gi)) {
          const candidate = new URL(match[1].trim());
          await assertPublicHttpUrl(candidate.toString());
          if (candidate.origin === origin.origin) urls.add(candidate.toString());
        }
      }
      return [...urls];
    } catch {
      return [];
    }
  }

  private async downloadAssets(
    runId: string,
    pageKey: string,
    assetUrls: string[]
  ): Promise<{ count: number; assetUrls: string[] }> {
    const assetDirectory = path.join(config.artifactsPath, `${runId}-assets`, pageKey);
    fs.mkdirSync(assetDirectory, { recursive: true });
    let count = 0;
    const seen = new Set<string>();
    const queue = [...assetUrls];
    let cursor = 0;
    while (cursor < queue.length && seen.size < config.crawlerMaxAssetsPerPage) {
      const assetUrl = queue[cursor++];
      let url: URL;
      try {
        url = new URL(assetUrl);
        url.hash = "";
      } catch {
        continue;
      }
      const normalizedUrl = url.toString();
      if (seen.has(normalizedUrl)) continue;
      seen.add(normalizedUrl);
      let filePath: string | null = null;
      try {
        const response = await this.fetchPublicResource(url);
        if (!response.ok) {
          await response.body?.cancel();
          continue;
        }
        const contentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        if (!isStaticResource(contentType, url) || !response.body) {
          await response.body?.cancel();
          continue;
        }
        filePath = crawlAssetPath(config.artifactsPath, runId, pageKey, normalizedUrl);
        await pipeline(Readable.from(response.body), fs.createWriteStream(filePath));
        const fileSize = fs.statSync(filePath).size;
        if (fileSize === 0) {
          fs.rmSync(filePath, { force: true });
          continue;
        }
        count++;

        const extension = path.extname(url.pathname).toLowerCase();
        const isTextResource = contentType === "text/css" || JAVASCRIPT_TYPES.has(contentType) ||
          contentType === "application/json" || contentType.endsWith("+json") ||
          contentType === "image/svg+xml" ||
          contentType === "application/vnd.apple.mpegurl" || contentType === "application/x-mpegurl" ||
          contentType === "application/dash+xml" ||
          /\.(css|m?js|map|json|webmanifest|svgz?|m3u8|mpd|xml)$/i.test(extension);
        if (isTextResource && fileSize <= MAX_INLINE_TEXT_ASSET_BYTES &&
          seen.size + queue.length < config.crawlerMaxAssetsPerPage) {
          const resourceBase = response.url || normalizedUrl;
          for (const reference of extractResourceReferences(fs.readFileSync(filePath, "utf8"), contentType, resourceBase)) {
            queue.push(reference);
          }
        }
      } catch (error) {
        if (filePath && fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
        console.warn(
          `Failed to capture crawl asset ${url.origin}${url.pathname}:`,
          error instanceof Error ? error.name : "UnknownError"
        );
      }
    }
    return { count, assetUrls: [...seen] };
  }
}
