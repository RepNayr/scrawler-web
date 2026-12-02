import { randomUUID } from "node:crypto";
import fs from "node:fs";
import type { AnalysisReport, CrawledPage, EvidenceRecord } from "@extractor/shared";

export function analyzeCrawl(runId: string, pages: CrawledPage[]): AnalysisReport {
  const now = new Date().toISOString();
  const evidence: EvidenceRecord[] = [];
  const scriptSources = pages.flatMap((page) => page.scriptUrls);
  const cssSources = pages.flatMap((page) => page.extractedCss);
  const htmlSources = pages.flatMap((page) => {
    if (!page.domSnapshotPath || !fs.existsSync(page.domSnapshotPath)) return [];
    return [fs.readFileSync(page.domSnapshotPath, "utf8")];
  });

  const frameworkDetections: AnalysisReport["frameworkDetections"] = [];
  const checks: Array<{ name: string; patterns: RegExp[]; evidenceText: string }> = [
    { name: "React", patterns: [/react(?:\.min)?\.js/i, /__react/i, /react-dom/i], evidenceText: "React/ReactDOM marker" },
    { name: "Vue", patterns: [/vue(?:\.min)?\.js/i, /__vue__/i, /data-v-/i], evidenceText: "Vue marker" },
    { name: "Angular", patterns: [/ng-[a-z]/i, /angular/i, /platform-browser/i], evidenceText: "Angular marker" },
    { name: "Next.js", patterns: [/\/_next\//i, /__next/i], evidenceText: "Next.js marker" },
    { name: "Tailwind CSS", patterns: /-/.test("") ? [] : [/tailwind/i, /class=["'][^"']*(?:flex|grid|text-[a-z])/i], evidenceText: "Tailwind-style marker" }
  ];
  for (const check of checks) {
    const matches = [...scriptSources, ...cssSources, ...htmlSources]
      .filter((text) => check.patterns.some((pattern) => pattern.test(text)))
      .slice(0, 3);
    if (matches.length > 0) {
      const confidence = Math.min(0.95, 0.55 + matches.length * 0.12);
      frameworkDetections.push({ name: check.name, confidence, evidence: matches.map((match) => match.slice(0, 160)) });
      evidence.push(makeEvidence("inferred", "technology", check.name, check.evidenceText, pages[0]?.url ?? "", confidence, now));
    }
  }

  const colorSet = new Set<string>();
  const fontSet = new Set<string>();
  const fontSizeSet = new Set<string>();
  const spacingSet = new Set<string>();
  for (const css of cssSources) {
    for (const color of css.matchAll(/(?:#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\))/gi)) colorSet.add(color[0].toLowerCase());
    for (const font of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) fontSet.add(font[1].trim());
    for (const size of css.matchAll(/font-size\s*:\s*([^;}]+)/gi)) fontSizeSet.add(size[1].trim());
    for (const spacing of css.matchAll(/(?:padding|margin|gap)\s*:\s*([^;}]+)/gi)) spacingSet.add(spacing[1].trim());
  }

  let headerCount = 0;
  let navCount = 0;
  let mainCount = 0;
  let footerCount = 0;
  let buttonCount = 0;
  let formCount = 0;
  let flexContainers = 0;
  let gridContainers = 0;
  for (const html of htmlSources) {
    headerCount += (html.match(/<header\b/gi) ?? []).length;
    navCount += (html.match(/<nav\b/gi) ?? []).length;
    mainCount += (html.match(/<main\b/gi) ?? []).length;
    footerCount += (html.match(/<footer\b/gi) ?? []).length;
    buttonCount += (html.match(/<button\b/gi) ?? []).length;
    formCount += (html.match(/<form\b/gi) ?? []).length;
  }
  for (const css of cssSources) {
    flexContainers += (css.match(/display\s*:\s*flex/gi) ?? []).length;
    gridContainers += (css.match(/display\s*:\s*grid/gi) ?? []).length;
  }

  const componentSummary = [
    { kind: "header", count: headerCount },
    { kind: "navigation", count: navCount },
    { kind: "main", count: mainCount },
    { kind: "footer", count: footerCount },
    { kind: "button", count: buttonCount },
    { kind: "form", count: formCount }
  ].filter((item) => item.count > 0);

  for (const page of pages) {
    evidence.push(makeEvidence("observed", "page", page.url, `HTTP ${page.statusCode ?? "unknown"}; ${page.htmlBytes} HTML bytes`, page.url, 1, now));
  }
  evidence.push(makeEvidence("observed", "design", "Observed CSS values", `${colorSet.size} colors, ${fontSet.size} font families, ${fontSizeSet.size} font sizes`, pages[0]?.url ?? "", 1, now));

  return {
    id: randomUUID(),
    runId,
    status: "completed",
    frameworkDetections,
    designTokens: {
      colors: [...colorSet].slice(0, 40),
      fonts: [...fontSet].slice(0, 20),
      fontSizes: [...fontSizeSet].slice(0, 20),
      spacing: [...spacingSet].slice(0, 30)
    },
    componentSummary,
    layoutSummary: { flexContainers, gridContainers },
    createdAt: now,
    evidence
  };
}

function makeEvidence(
  kind: EvidenceRecord["kind"],
  category: string,
  subject: string,
  detail: string,
  source: string,
  confidence: number,
  createdAt: string
): EvidenceRecord {
  return {
    id: randomUUID(),
    reportId: "",
    kind,
    category,
    subject,
    detail,
    source,
    confidence,
    createdAt
  };
}
