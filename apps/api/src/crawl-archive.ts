import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { strToU8, zipSync } from "fflate";
import { init as initializeModuleLexer, parse as parseModule } from "es-module-lexer";
import { parse, serialize, type DefaultTreeAdapterMap } from "parse5";
import type { CrawledPage, CrawlRun } from "@extractor/shared";

export function crawlPageKey(url: string): string {
  return createHash("sha256").update(url).digest("hex").slice(0, 20);
}

export function crawlAssetPath(artifactsPath: string, runId: string, pageKey: string, url: string): string {
  let extension = path.extname(new URL(url).pathname).replace(/[^a-z0-9.]/gi, "").toLowerCase();
  if (!extension || extension.length > 12) extension = ".asset";
  const hash = createHash("sha256").update(url).digest("hex");
  return path.join(artifactsPath, `${runId}-assets`, pageKey, `${hash}${extension}`);
}

export function crawlSourcePath(artifactsPath: string, runId: string, pageKey: string): string {
  return path.join(artifactsPath, `${runId}-${pageKey}-source.html`);
}

function safeSegment(value: string): string {
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    // Keep malformed path segments as their encoded form.
  }
  const safe = decoded
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/[. ]+$/g, "");
  if (!safe || safe === "." || safe === "..") return "_";
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(safe) ? `_${safe}` : safe;
}

function appendQueryHash(filename: string, search: string): string {
  if (!search) return filename;
  const suffix = createHash("sha256").update(search).digest("hex").slice(0, 8);
  const extension = path.posix.extname(filename);
  return extension
    ? `${filename.slice(0, -extension.length)}-${suffix}${extension}`
    : `${filename}-${suffix}`;
}

function urlArchivePath(input: string, root: string, page: boolean): string {
  const url = new URL(input);
  const segments = url.pathname.split("/").filter(Boolean).map(safeSegment);
  if (page) {
    const last = segments[segments.length - 1] ?? "";
    if (!last || url.pathname.endsWith("/") || !path.posix.extname(last)) {
      segments.push("index.html");
    } else if (!/\.html?$/i.test(last)) {
      segments[segments.length - 1] = `${last}.html`;
    }
  } else if (segments.length === 0 || url.pathname.endsWith("/")) {
    segments.push("index.asset");
  }
  const finalName = appendQueryHash(segments[segments.length - 1], url.search);
  segments[segments.length - 1] = finalName;
  return `${root}/${segments.join("/")}`;
}

function pageArchivePath(url: string): string {
  return urlArchivePath(url, "site", true);
}

function assetArchivePath(url: string): string {
  const parsed = new URL(url);
  return urlArchivePath(url, `assets/${safeSegment(parsed.host)}`, false);
}

function normalizedUrl(input: string, baseUrl: string): string | null {
  try {
    const url = new URL(input, baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function safeArtifactPath(artifactsPath: string, filePath: string | null): string | null {
  if (!filePath) return null;
  const root = path.resolve(artifactsPath);
  const resolved = path.resolve(filePath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) return null;
  return resolved;
}

function addFile(files: Record<string, Uint8Array>, archivePath: string, filePath: string | null): boolean {
  if (!filePath || !fs.existsSync(filePath) || !fs.lstatSync(filePath).isFile()) return false;
  files[archivePath] = new Uint8Array(fs.readFileSync(filePath));
  return true;
}

function relativeArchivePath(fromPath: string, toPath: string): string {
  const relative = path.posix.relative(path.posix.dirname(fromPath), toPath);
  return relative.startsWith(".") ? relative : `./${relative}`;
}

function encodeArchivePath(archivePath: string): string {
  return archivePath.split("/").map((segment) => encodeURIComponent(segment)).join("/");
}

function rewriteReference(
  reference: string,
  baseUrl: string,
  fromPath: string,
  pagePaths: Map<string, string>,
  assetPaths: Map<string, string>
): string {
  const resolved = normalizedUrl(reference.trim(), baseUrl);
  if (!resolved) return reference;
  const target = pagePaths.get(resolved) ?? assetPaths.get(resolved);
  if (!target) return reference;
  const fragment = (() => {
    try {
      return new URL(reference, baseUrl).hash;
    } catch {
      return "";
    }
  })();
  return `${encodeArchivePath(relativeArchivePath(fromPath, target))}${fragment}`;
}

function rewriteKnownAssetPaths(
  source: string,
  baseUrl: string,
  assetPaths: Map<string, string>
): string {
  const origin = new URL(baseUrl).origin;
  const replacements = new Map<string, string>();
  for (const [assetUrl] of assetPaths) {
    const parsed = new URL(assetUrl);
    const references = parsed.origin === origin
      ? [`${parsed.pathname}${parsed.search}`, parsed.toString()]
      : [parsed.toString()];
    for (const reference of references) {
      const replacement = `/${encodeArchivePath(assetPaths.get(assetUrl)!)}`;
      replacements.set(reference, replacement);
      const escapedReference = reference.replace(/\//g, "\\/");
      if (escapedReference !== reference) replacements.set(escapedReference, replacement.replace(/\//g, "\\/"));
    }
  }
  if (replacements.size === 0) return source;
  const escaped = [...replacements.keys()]
    .sort((left, right) => right.length - left.length)
    .map((reference) => reference.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(^|[^A-Za-z0-9_./-])(${escaped.join("|")})`, "g");
  return source.replace(pattern, (_match, prefix: string, reference: string) => `${prefix}${replacements.get(reference)!}`);
}

function rewriteSrcset(
  value: string,
  baseUrl: string,
  fromPath: string,
  pagePaths: Map<string, string>,
  assetPaths: Map<string, string>
): string {
  if (/data:/i.test(value)) return value;
  return value.split(",").map((candidate) => {
    const [url, ...descriptors] = candidate.trim().split(/\s+/);
    if (!url) return candidate;
    const rewritten = rewriteReference(url, baseUrl, fromPath, pagePaths, assetPaths);
    return [rewritten, ...descriptors].join(" ");
  }).join(", ");
}

function rewriteCss(
  css: string,
  baseUrl: string,
  fromPath: string,
  pagePaths: Map<string, string>,
  assetPaths: Map<string, string>
): string {
  const withUrls = css.replace(/url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/gi, (match, quote: string | undefined, quoted: string | undefined, unquoted: string | undefined) => {
    const reference = (quoted ?? unquoted ?? "").trim();
    if (!reference) return match;
    const rewritten = rewriteReference(reference, baseUrl, fromPath, pagePaths, assetPaths);
    return `url("${rewritten}")`;
  });
  const withImports = withUrls.replace(/(@import\s+)(["'])(.*?)\2/gi, (match, prefix: string, quote: string, reference: string) => {
    const rewritten = rewriteReference(reference, baseUrl, fromPath, pagePaths, assetPaths);
    return `${prefix}${quote}${rewritten}${quote}`;
  });
  return rewriteKnownAssetPaths(withImports, baseUrl, assetPaths);
}

function rewriteHlsManifest(
  manifest: string,
  baseUrl: string,
  fromPath: string,
  assetPaths: Map<string, string>
): string {
  const rewriteUri = (uri: string) => rewriteReference(uri, baseUrl, fromPath, new Map(), assetPaths);
  return manifest.split(/\r?\n/).map((line) => {
    if (!line.trim()) return line;
    if (!line.startsWith("#")) return rewriteUri(line.trim());
    return line.replace(/URI=(["'])(.*?)\1/gi, (_match, quote: string, uri: string) => `URI=${quote}${rewriteUri(uri)}${quote}`);
  }).join("\n");
}

function rewriteDashManifest(
  manifest: string,
  baseUrl: string,
  fromPath: string,
  assetPaths: Map<string, string>
): string {
  const rewriteUri = (uri: string) => rewriteReference(uri, baseUrl, fromPath, new Map(), assetPaths);
  const attributes = manifest.replace(
    /\b(media|sourceURL)\s*=\s*(["'])(.*?)\2/gi,
    (_match, name: string, quote: string, uri: string) => `${name}=${quote}${rewriteUri(uri)}${quote}`
  );
  return attributes.replace(
    /(<BaseURL\b[^>]*>)([\s\S]*?)(<\/BaseURL\s*>)/gi,
    (_match, open: string, uri: string, close: string) => `${open}${rewriteUri(uri.trim())}${close}`
  );
}

async function rewriteJavaScriptModules(
  source: string,
  baseUrl: string,
  fromPath: string,
  assetPaths: Map<string, string>
): Promise<string> {
  await initializeModuleLexer;
  const [imports] = parseModule(source);
  const edits = imports
    .filter((entry) => entry.n && /^(?:\.{1,2}\/|\/|https?:\/\/|\/\/)/i.test(entry.n))
    .map((entry) => {
      const specifier = entry.n ?? "";
      return {
        start: entry.s,
        end: entry.e,
        replacement: rewriteReference(specifier, baseUrl, fromPath, new Map(), assetPaths)
      };
    })
    .filter((entry) => source.slice(entry.start, entry.end) !== entry.replacement)
    .sort((left, right) => right.start - left.start);

  let rewritten = source;
  for (const edit of edits) {
    rewritten = `${rewritten.slice(0, edit.start)}${edit.replacement}${rewritten.slice(edit.end)}`;
  }
  return rewriteKnownAssetPaths(rewritten, baseUrl, assetPaths);
}

function rewriteHtml(
  html: string,
  pageUrl: string,
  pagePath: string,
  pagePaths: Map<string, string>,
  assetPaths: Map<string, string>
): string {
  const document = parse(html);
  const rewriteNode = (node: DefaultTreeAdapterMap["node"]): void => {
    if ("tagName" in node) {
      for (const attribute of node.attrs) {
        if (attribute.name === "srcset" || attribute.name === "imagesrcset") {
          attribute.value = rewriteSrcset(attribute.value, pageUrl, pagePath, pagePaths, assetPaths);
        } else if (["src", "href", "poster", "xlink:href", "data-src", "data-original"].includes(attribute.name)) {
          attribute.value = rewriteReference(attribute.value, pageUrl, pagePath, pagePaths, assetPaths);
        } else if (attribute.name === "style") {
          attribute.value = rewriteCss(attribute.value, pageUrl, pagePath, pagePaths, assetPaths);
        }
      }
      if (node.tagName === "style") {
        for (const child of node.childNodes) {
          if ("value" in child) child.value = rewriteCss(child.value, pageUrl, pagePath, pagePaths, assetPaths);
        }
      } else if (node.tagName === "script") {
        for (const child of node.childNodes) {
          if ("value" in child) child.value = rewriteKnownAssetPaths(child.value, pageUrl, assetPaths);
        }
      }
    }
    if ("childNodes" in node) {
      for (const child of node.childNodes) rewriteNode(child);
    }
  };
  rewriteNode(document);
  return serialize(document);
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}

export async function createCrawlArchive(
  run: CrawlRun,
  pages: CrawledPage[],
  artifactsPath: string
): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  const mappedAssetPaths = new Set<string>();
  const pagePaths = new Map<string, string>();
  const assetPaths = new Map<string, string>();
  const pageKeys = pages.map((page) => crawlPageKey(page.url));

  for (const page of pages) {
    const normalized = normalizedUrl(page.url, page.url);
    if (!normalized) continue;
    const archivePath = pageArchivePath(normalized);
    pagePaths.set(normalized, archivePath);
    const alias = new URL(normalized);
    if (alias.pathname !== "/") {
      alias.pathname = alias.pathname.endsWith("/") ? alias.pathname.slice(0, -1) : `${alias.pathname}/`;
      const aliasUrl = normalizedUrl(alias.toString(), alias.toString());
      if (aliasUrl && !pagePaths.has(aliasUrl)) pagePaths.set(aliasUrl, archivePath);
    }
  }

  pages.forEach((page, index) => {
    const pageKey = pageKeys[index];
    for (const resourceUrl of page.assetUrls) {
      const normalized = normalizedUrl(resourceUrl, page.url);
      if (!normalized || assetPaths.has(normalized)) continue;
      try {
        const source = crawlAssetPath(artifactsPath, run.id, pageKey, normalized);
        const archivePath = assetArchivePath(normalized);
        if (addFile(files, archivePath, source)) {
          assetPaths.set(normalized, archivePath);
          mappedAssetPaths.add(path.resolve(source));
        }
      } catch {
        // Invalid resource URLs remain listed in the page manifest without a local file.
      }
    }
  });

  const archivedPages = pages.map((page, index) => {
    const pageNumber = index + 1;
    const pagePath = pagePaths.get(normalizedUrl(page.url, page.url) ?? "") ?? `site/page-${pageNumber}.html`;
    const screenshotPath = `screenshots/page-${String(pageNumber).padStart(3, "0")}.png`;
    const rawSource = crawlSourcePath(artifactsPath, run.id, pageKeys[index]);
    const settledHtml = safeArtifactPath(artifactsPath, page.domSnapshotPath);
    const originalHtml = safeArtifactPath(artifactsPath, rawSource);
    const sourceHtml = settledHtml && fs.existsSync(settledHtml) ? settledHtml : originalHtml;
    let htmlPath: string | null = null;
    if (sourceHtml && fs.existsSync(sourceHtml) && fs.lstatSync(sourceHtml).isFile()) {
      files[pagePath] = strToU8(rewriteHtml(
        fs.readFileSync(sourceHtml, "utf8"),
        page.url,
        pagePath,
        pagePaths,
        assetPaths
      ));
      htmlPath = pagePath;
    }
    const screenshotSource = safeArtifactPath(artifactsPath, page.screenshotPath);
    const hasScreenshot = addFile(files, screenshotPath, screenshotSource);

    return {
      url: page.url,
      title: page.title,
      statusCode: page.statusCode,
      depth: page.depth,
      path: htmlPath,
      screenshotPath: hasScreenshot ? screenshotPath : null,
      stylesheets: page.stylesheetUrls.map((url) => ({
        url,
        path: assetPaths.get(normalizedUrl(url, page.url) ?? "") ?? null
      })),
      scripts: page.scriptUrls.map((url) => ({
        url,
        path: assetPaths.get(normalizedUrl(url, page.url) ?? "") ?? null
      })),
      resources: page.assetUrls.map((url) => ({
        url,
        path: assetPaths.get(normalizedUrl(url, page.url) ?? "") ?? null
      }))
    };
  });

  const stylesheetUrls = new Set(
    pages.flatMap((page) => page.stylesheetUrls.map((url) => normalizedUrl(url, page.url)).filter((url): url is string => Boolean(url)))
  );
  const scriptUrls = new Set(
    pages.flatMap((page) => page.scriptUrls.map((url) => normalizedUrl(url, page.url)).filter((url): url is string => Boolean(url)))
  );
  for (const [url, archivePath] of assetPaths) {
    const extension = path.extname(new URL(url).pathname).toLowerCase();
    if (!stylesheetUrls.has(url) && !scriptUrls.has(url) &&
      ![".css", ".js", ".mjs", ".m3u8", ".mpd"].includes(extension)) continue;
    const source = files[archivePath];
    if (source) {
      const contents = new TextDecoder().decode(source);
      if (extension === ".css" || stylesheetUrls.has(url)) {
        files[archivePath] = strToU8(rewriteCss(contents, url, archivePath, pagePaths, assetPaths));
      } else if (scriptUrls.has(url) || extension === ".js" || extension === ".mjs") {
        files[archivePath] = strToU8(await rewriteJavaScriptModules(contents, url, archivePath, assetPaths));
      } else if (extension === ".m3u8") {
        files[archivePath] = strToU8(rewriteHlsManifest(contents, url, archivePath, assetPaths));
      } else {
        files[archivePath] = strToU8(rewriteDashManifest(contents, url, archivePath, assetPaths));
      }
    }
  }

  const assetRoot = path.resolve(artifactsPath, `${run.id}-assets`);
  const artifactsRoot = path.resolve(artifactsPath);
  let unmappedAssets = 0;
  if (assetRoot.startsWith(`${artifactsRoot}${path.sep}`) && fs.existsSync(assetRoot)) {
    const addUnmapped = (directory: string, relativeDirectory: string) => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const absolute = path.join(directory, entry.name);
        const relative = path.join(relativeDirectory, entry.name).replaceAll("\\", "/");
        if (entry.isDirectory()) {
          addUnmapped(absolute, relative);
        } else if (entry.isFile() && !mappedAssetPaths.has(path.resolve(absolute))) {
          const archivePath = `assets/unmapped/${relative}`;
          if (!files[archivePath]) {
            files[archivePath] = new Uint8Array(fs.readFileSync(absolute));
            unmappedAssets++;
          }
        }
      }
    };
    addUnmapped(assetRoot, "");
  }

  const manifest = {
    format: "scrawler-crawl-archive-v1",
    crawlRun: {
      id: run.id,
      projectId: run.projectId,
      status: run.status,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      maxPages: run.maxPages,
      maxDepth: run.maxDepth,
      pagesCrawled: run.pagesCrawled
    },
    pages: archivedPages,
    unmappedAssets,
    limitations: [
      "Serve the extracted directory over HTTP, then open site/index.html to browse the local page mirror and captured local assets.",
      "Runtime JavaScript requests, authenticated content, browser storage, DRM-protected media, and uncaptured lazy resources may still require the original site.",
      "Only pages discovered within the crawl's configured same-origin page and depth limits are included."
    ]
  };
  files["manifest.json"] = strToU8(JSON.stringify(manifest, null, 2));
  const pageLinks = archivedPages
    .filter((page): page is typeof page & { path: string } => Boolean(page.path))
    .map((page) => `<li><a href="${escapeHtml(encodeArchivePath(page.path))}">${escapeHtml(page.title || page.url)}</a><small>${escapeHtml(page.url)}</small></li>`)
    .join("\n");
  files["index.html"] = strToU8(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Scrawler archive</title>` +
    `<style>body{max-width:900px;margin:48px auto;padding:0 20px;font:16px/1.5 system-ui;background:#0e1117;color:#e6edf3}a{color:#8ab4ff}li{margin:12px 0}small{display:block;color:#9da7b3;font-size:12px}</style></head>` +
    `<body><h1>Scrawler website archive</h1><p>${archivedPages.length} captured page(s)</p><ul>${pageLinks}</ul></body></html>`
  );
  files["README.txt"] = strToU8(
    "Scrawler website archive\n\n" +
    "Serve this folder over HTTP (for example: python -m http.server 8000) and open http://localhost:8000. Opening over file:// can block JavaScript modules and other browser features. The root index.html links captured pages; the website root is site/index.html.\n" +
    "Pages use the settled browser DOM when available, so loading/entrance animations are captured after they complete rather than replayed. Pages and downloaded assets are stored in URL-shaped folders, and known local references are rewritten to use the archived files.\n" +
    "See manifest.json for source URLs, capture status, and limitations.\n" +
    "Use this archive only for websites you own or are authorized to archive.\n"
  );
  return zipSync(files, { level: 1 });
}
