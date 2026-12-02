import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AiTask, AnalysisReport, CreateProjectInput, CrawledPage, CrawlRun, EvidenceRecord, Notification, PlatformStatus, Project, ReconstructionRun, ValidationRun } from "@extractor/shared";
import { randomUUID } from "node:crypto";

export class Database {
  private readonly db: DatabaseSync;

  constructor(databasePath: string) {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    this.db = new DatabaseSync(databasePath);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        target_url TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('draft', 'crawling', 'completed', 'failed')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects(updated_at DESC);
      CREATE TABLE IF NOT EXISTS crawl_runs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
        max_pages INTEGER NOT NULL,
        max_depth INTEGER NOT NULL,
        started_at TEXT,
        completed_at TEXT,
        error TEXT,
        pages_crawled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS crawled_pages (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        status_code INTEGER,
        crawl_error TEXT,
        depth INTEGER NOT NULL,
        html_bytes INTEGER NOT NULL,
        screenshot_path TEXT,
        dom_snapshot_path TEXT,
        stylesheet_urls TEXT NOT NULL DEFAULT '[]',
        script_urls TEXT NOT NULL DEFAULT '[]',
        asset_urls TEXT NOT NULL DEFAULT '[]',
        extracted_css TEXT NOT NULL DEFAULT '[]',
        downloaded_assets INTEGER NOT NULL DEFAULT 0,
        crawled_at TEXT NOT NULL,
        FOREIGN KEY(run_id) REFERENCES crawl_runs(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_crawl_runs_project ON crawl_runs(project_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_crawled_pages_run ON crawled_pages(run_id);
      CREATE TABLE IF NOT EXISTS analysis_reports (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        report_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(run_id) REFERENCES crawl_runs(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS evidence_records (
        id TEXT PRIMARY KEY,
        report_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('observed', 'inferred')),
        category TEXT NOT NULL,
        subject TEXT NOT NULL,
        detail TEXT NOT NULL,
        source TEXT NOT NULL,
        confidence REAL NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(report_id) REFERENCES analysis_reports(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_analysis_reports_run ON analysis_reports(run_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS reconstruction_runs (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'building', 'completed', 'failed')),
        framework TEXT NOT NULL,
        output_path TEXT,
        build_output TEXT,
        error TEXT,
        created_at TEXT NOT NULL,
        completed_at TEXT,
        FOREIGN KEY(run_id) REFERENCES crawl_runs(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_reconstruction_runs_run ON reconstruction_runs(run_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS validation_runs (
        id TEXT PRIMARY KEY,
        reconstruction_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'running', 'completed', 'failed')),
        score INTEGER NOT NULL,
        report_json TEXT NOT NULL,
        build_output TEXT,
        created_at TEXT NOT NULL,
        completed_at TEXT,
        FOREIGN KEY(reconstruction_id) REFERENCES reconstruction_runs(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_validation_runs_reconstruction ON validation_runs(reconstruction_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS ai_tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        task_type TEXT NOT NULL CHECK(task_type IN ('explain', 'diagnose', 'plan')),
        status TEXT NOT NULL CHECK(status IN ('pending', 'completed', 'failed')),
        prompt_summary TEXT NOT NULL,
        response TEXT,
        input_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        completed_at TEXT,
        error TEXT,
        FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ai_tasks_project ON ai_tasks(project_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK(type IN ('info', 'success', 'warning')),
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL,
        read INTEGER NOT NULL DEFAULT 0
      );
    `);
    this.ensureCrawledPageColumns();
  }

  private ensureCrawledPageColumns(): void {
    const columns = this.db.prepare("PRAGMA table_info(crawled_pages)").all()
      .map((row) => String(row.name));
    const additions: Record<string, string> = {
      dom_snapshot_path: "TEXT",
      stylesheet_urls: "TEXT NOT NULL DEFAULT '[]'",
      script_urls: "TEXT NOT NULL DEFAULT '[]'",
      asset_urls: "TEXT NOT NULL DEFAULT '[]'",
      extracted_css: "TEXT NOT NULL DEFAULT '[]'",
      downloaded_assets: "INTEGER NOT NULL DEFAULT 0",
      crawl_error: "TEXT"
    };
    for (const [name, definition] of Object.entries(additions)) {
      if (!columns.includes(name)) {
        this.db.exec(`ALTER TABLE crawled_pages ADD COLUMN ${name} ${definition}`);
      }
    }
  }

  close(): void {
    this.db.close();
  }

  listProjects(): Project[] {
    const rows = this.db.prepare(
      "SELECT id, name, target_url, status, created_at, updated_at FROM projects ORDER BY updated_at DESC"
    ).all();
    return rows.map((row) => this.toProject(row));
  }

  getProject(id: string): Project | undefined {
    const row = this.db.prepare(
      "SELECT id, name, target_url, status, created_at, updated_at FROM projects WHERE id = ?"
    ).get(id);
    return row ? this.toProject(row) : undefined;
  }

  createProject(input: CreateProjectInput): Project {
    const now = new Date().toISOString();
    const project: Project = {
      id: randomUUID(),
      name: input.name,
      targetUrl: input.targetUrl,
      status: "draft",
      createdAt: now,
      updatedAt: now
    };
    this.db.prepare(
      "INSERT INTO projects (id, name, target_url, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(project.id, project.name, project.targetUrl, project.status, project.createdAt, project.updatedAt);
    return project;
  }

  deleteProject(id: string): boolean {
    const result = this.db.prepare("DELETE FROM projects WHERE id = ?").run(id);
    return result.changes > 0;
  }

  createCrawlRun(projectId: string, maxPages: number, maxDepth: number): CrawlRun {
    const now = new Date().toISOString();
    const run: CrawlRun = {
      id: randomUUID(),
      projectId,
      status: "pending",
      maxPages,
      maxDepth,
      startedAt: null,
      completedAt: null,
      error: null,
      pagesCrawled: 0,
      createdAt: now
    };
    this.db.prepare(
      "INSERT INTO crawl_runs (id, project_id, status, max_pages, max_depth, started_at, completed_at, error, pages_crawled, created_at) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, 0, ?)"
    ).run(run.id, run.projectId, run.status, run.maxPages, run.maxDepth, run.createdAt);
    this.db.prepare("UPDATE projects SET status = 'crawling', updated_at = ? WHERE id = ?").run(now, projectId);
    return run;
  }

  updateCrawlRun(id: string, values: Partial<Pick<CrawlRun, "status" | "startedAt" | "completedAt" | "error" | "pagesCrawled">>): CrawlRun | undefined {
    const existing = this.getCrawlRun(id);
    if (!existing) return undefined;
    const next = { ...existing, ...values };
    this.db.prepare(
      "UPDATE crawl_runs SET status = ?, started_at = ?, completed_at = ?, error = ?, pages_crawled = ? WHERE id = ?"
    ).run(next.status, next.startedAt, next.completedAt, next.error, next.pagesCrawled, id);
    if (next.status === "completed" || next.status === "failed" || next.status === "cancelled") {
      const projectStatus = next.status === "completed" ? "completed" : next.status === "failed" ? "failed" : "draft";
      this.db.prepare("UPDATE projects SET status = ?, updated_at = ? WHERE id = ?").run(projectStatus, new Date().toISOString(), next.projectId);
    }
    return next;
  }

  getCrawlRun(id: string): CrawlRun | undefined {
    const row = this.db.prepare(
      "SELECT id, project_id, status, max_pages, max_depth, started_at, completed_at, error, pages_crawled, created_at FROM crawl_runs WHERE id = ?"
    ).get(id);
    return row ? this.toCrawlRun(row) : undefined;
  }

  listCrawlRuns(projectId: string): CrawlRun[] {
    const rows = this.db.prepare(
      "SELECT id, project_id, status, max_pages, max_depth, started_at, completed_at, error, pages_crawled, created_at FROM crawl_runs WHERE project_id = ? ORDER BY created_at DESC"
    ).all(projectId);
    return rows.map((row) => this.toCrawlRun(row));
  }

  addCrawledPage(page: Omit<CrawledPage, "id">): CrawledPage {
    const result: CrawledPage = { id: randomUUID(), ...page };
    this.db.prepare(
      "INSERT INTO crawled_pages (id, run_id, url, title, status_code, crawl_error, depth, html_bytes, screenshot_path, dom_snapshot_path, stylesheet_urls, script_urls, asset_urls, extracted_css, downloaded_assets, crawled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      result.id, result.runId, result.url, result.title, result.statusCode, result.crawlError, result.depth,
      result.htmlBytes, result.screenshotPath, result.domSnapshotPath,
      JSON.stringify(result.stylesheetUrls), JSON.stringify(result.scriptUrls),
      JSON.stringify(result.assetUrls), JSON.stringify(result.extractedCss),
      result.downloadedAssets, result.crawledAt
    );
    return result;
  }

  listCrawledPages(runId: string): CrawledPage[] {
    const rows = this.db.prepare(
      "SELECT id, run_id, url, title, status_code, crawl_error, depth, html_bytes, screenshot_path, dom_snapshot_path, stylesheet_urls, script_urls, asset_urls, extracted_css, downloaded_assets, crawled_at FROM crawled_pages WHERE run_id = ? ORDER BY crawled_at, rowid"
    ).all(runId);
    return rows.map((row) => ({
      id: String(row.id),
      runId: String(row.run_id),
      url: String(row.url),
      title: String(row.title),
      statusCode: row.status_code == null ? null : Number(row.status_code),
      crawlError: row.crawl_error == null ? null : String(row.crawl_error),
      depth: Number(row.depth),
      htmlBytes: Number(row.html_bytes),
      screenshotPath: row.screenshot_path == null ? null : String(row.screenshot_path),
      domSnapshotPath: row.dom_snapshot_path == null ? null : String(row.dom_snapshot_path),
      stylesheetUrls: this.parseJsonArray(row.stylesheet_urls),
      scriptUrls: this.parseJsonArray(row.script_urls),
      assetUrls: this.parseJsonArray(row.asset_urls),
      extractedCss: this.parseJsonArray(row.extracted_css),
      downloadedAssets: Number(row.downloaded_assets ?? 0),
      crawledAt: String(row.crawled_at)
    }));
  }

  saveAnalysisReport(report: AnalysisReport): AnalysisReport {
    this.db.prepare(
      "INSERT OR REPLACE INTO analysis_reports (id, run_id, report_json, created_at) VALUES (?, ?, ?, ?)"
    ).run(report.id, report.runId, JSON.stringify({ ...report, evidence: [] }), report.createdAt);
    this.db.prepare("DELETE FROM evidence_records WHERE report_id = ?").run(report.id);
    for (const evidence of report.evidence) {
      this.db.prepare(
        "INSERT INTO evidence_records (id, report_id, kind, category, subject, detail, source, confidence, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(evidence.id, report.id, evidence.kind, evidence.category, evidence.subject, evidence.detail, evidence.source, evidence.confidence, evidence.createdAt);
    }
    return report;
  }

  getAnalysisReport(runId: string): AnalysisReport | undefined {
    const row = this.db.prepare(
      "SELECT id, run_id, report_json, created_at FROM analysis_reports WHERE run_id = ? ORDER BY created_at DESC LIMIT 1"
    ).get(runId);
    if (!row) return undefined;
    const base = JSON.parse(String(row.report_json)) as Omit<AnalysisReport, "evidence">;
    const evidenceRows = this.db.prepare(
      "SELECT id, report_id, kind, category, subject, detail, source, confidence, created_at FROM evidence_records WHERE report_id = ?"
    ).all(String(row.id));
    const evidence: EvidenceRecord[] = evidenceRows.map((item) => ({
      id: String(item.id),
      reportId: String(item.report_id),
      kind: item.kind as EvidenceRecord["kind"],
      category: String(item.category),
      subject: String(item.subject),
      detail: String(item.detail),
      source: String(item.source),
      confidence: Number(item.confidence),
      createdAt: String(item.created_at)
    }));
    return { ...base, evidence };
  }

  createReconstructionRun(runId: string): ReconstructionRun {
    const now = new Date().toISOString();
    const reconstruction: ReconstructionRun = {
      id: randomUUID(),
      runId,
      status: "pending",
      framework: "react-vite",
      outputPath: null,
      buildOutput: null,
      error: null,
      createdAt: now,
      completedAt: null
    };
    this.db.prepare(
      "INSERT INTO reconstruction_runs (id, run_id, status, framework, output_path, build_output, error, created_at, completed_at) VALUES (?, ?, ?, ?, NULL, NULL, NULL, ?, NULL)"
    ).run(reconstruction.id, reconstruction.runId, reconstruction.status, reconstruction.framework, reconstruction.createdAt);
    return reconstruction;
  }

  updateReconstructionRun(id: string, values: Partial<Pick<ReconstructionRun, "status" | "outputPath" | "buildOutput" | "error" | "completedAt">>): ReconstructionRun | undefined {
    const existing = this.getReconstructionRun(id);
    if (!existing) return undefined;
    const next = { ...existing, ...values };
    this.db.prepare(
      "UPDATE reconstruction_runs SET status = ?, output_path = ?, build_output = ?, error = ?, completed_at = ? WHERE id = ?"
    ).run(next.status, next.outputPath, next.buildOutput, next.error, next.completedAt, id);
    return next;
  }

  getReconstructionRun(id: string): ReconstructionRun | undefined {
    const row = this.db.prepare(
      "SELECT id, run_id, status, framework, output_path, build_output, error, created_at, completed_at FROM reconstruction_runs WHERE id = ?"
    ).get(id);
    return row ? this.toReconstructionRun(row) : undefined;
  }

  listReconstructionRuns(runId: string): ReconstructionRun[] {
    const rows = this.db.prepare(
      "SELECT id, run_id, status, framework, output_path, build_output, error, created_at, completed_at FROM reconstruction_runs WHERE run_id = ? ORDER BY created_at DESC"
    ).all(runId);
    return rows.map((row) => this.toReconstructionRun(row));
  }

  createValidationRun(reconstructionId: string): ValidationRun {
    const now = new Date().toISOString();
    const validation: ValidationRun = {
      id: randomUUID(),
      reconstructionId,
      status: "pending",
      score: 0,
      issues: [],
      buildOutput: null,
      createdAt: now,
      completedAt: null
    };
    this.db.prepare(
      "INSERT INTO validation_runs (id, reconstruction_id, status, score, report_json, build_output, created_at, completed_at) VALUES (?, ?, ?, 0, ?, NULL, ?, NULL)"
    ).run(validation.id, reconstructionId, validation.status, JSON.stringify(validation.issues), validation.createdAt);
    return validation;
  }

  updateValidationRun(id: string, values: Partial<Pick<ValidationRun, "status" | "score" | "issues" | "buildOutput" | "completedAt">>): ValidationRun | undefined {
    const existing = this.getValidationRun(id);
    if (!existing) return undefined;
    const next = { ...existing, ...values };
    this.db.prepare(
      "UPDATE validation_runs SET status = ?, score = ?, report_json = ?, build_output = ?, completed_at = ? WHERE id = ?"
    ).run(next.status, next.score, JSON.stringify(next.issues), next.buildOutput, next.completedAt, id);
    return next;
  }

  getValidationRun(id: string): ValidationRun | undefined {
    const row = this.db.prepare(
      "SELECT id, reconstruction_id, status, score, report_json, build_output, created_at, completed_at FROM validation_runs WHERE id = ?"
    ).get(id);
    return row ? this.toValidationRun(row) : undefined;
  }

  listValidationRuns(reconstructionId: string): ValidationRun[] {
    const rows = this.db.prepare(
      "SELECT id, reconstruction_id, status, score, report_json, build_output, created_at, completed_at FROM validation_runs WHERE reconstruction_id = ? ORDER BY created_at DESC"
    ).all(reconstructionId);
    return rows.map((row) => this.toValidationRun(row));
  }

  createAiTask(projectId: string | null, taskType: AiTask["taskType"], promptSummary: string): AiTask {
    const now = new Date().toISOString();
    const task: AiTask = {
      id: randomUUID(),
      projectId,
      taskType,
      status: "pending",
      promptSummary,
      response: null,
      inputTokens: 0,
      outputTokens: 0,
      createdAt: now,
      completedAt: null,
      error: null
    };
    this.db.prepare(
      "INSERT INTO ai_tasks (id, project_id, task_type, status, prompt_summary, response, input_tokens, output_tokens, created_at, completed_at, error) VALUES (?, ?, ?, ?, ?, NULL, 0, 0, ?, NULL, NULL)"
    ).run(task.id, task.projectId, task.taskType, task.status, task.promptSummary, task.createdAt);
    return task;
  }

  updateAiTask(id: string, values: Partial<Pick<AiTask, "status" | "response" | "inputTokens" | "outputTokens" | "completedAt" | "error">>): AiTask | undefined {
    const existing = this.getAiTask(id);
    if (!existing) return undefined;
    const next = { ...existing, ...values };
    this.db.prepare(
      "UPDATE ai_tasks SET status = ?, response = ?, input_tokens = ?, output_tokens = ?, completed_at = ?, error = ? WHERE id = ?"
    ).run(next.status, next.response, next.inputTokens, next.outputTokens, next.completedAt, next.error, id);
    return next;
  }

  getAiTask(id: string): AiTask | undefined {
    const row = this.db.prepare(
      "SELECT id, project_id, task_type, status, prompt_summary, response, input_tokens, output_tokens, created_at, completed_at, error FROM ai_tasks WHERE id = ?"
    ).get(id);
    return row ? this.toAiTask(row) : undefined;
  }

  listAiTasks(projectId?: string): AiTask[] {
    const rows = projectId
      ? this.db.prepare("SELECT id, project_id, task_type, status, prompt_summary, response, input_tokens, output_tokens, created_at, completed_at, error FROM ai_tasks WHERE project_id = ? ORDER BY created_at DESC").all(projectId)
      : this.db.prepare("SELECT id, project_id, task_type, status, prompt_summary, response, input_tokens, output_tokens, created_at, completed_at, error FROM ai_tasks ORDER BY created_at DESC").all();
    return rows.map((row) => this.toAiTask(row));
  }

  getAiUsage(projectId?: string): number {
    const row = projectId
      ? this.db.prepare("SELECT COALESCE(SUM(input_tokens + output_tokens), 0) AS total FROM ai_tasks WHERE project_id = ?").get(projectId)
      : this.db.prepare("SELECT COALESCE(SUM(input_tokens + output_tokens), 0) AS total FROM ai_tasks").get();
    return Number(row?.total ?? 0);
  }

  private toProject(row: Record<string, unknown>): Project {
    return {
      id: String(row.id),
      name: String(row.name),
      targetUrl: String(row.target_url),
      status: row.status as Project["status"],
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    };
  }

  private toCrawlRun(row: Record<string, unknown>): CrawlRun {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      status: row.status as CrawlRun["status"],
      maxPages: Number(row.max_pages),
      maxDepth: Number(row.max_depth),
      startedAt: row.started_at == null ? null : String(row.started_at),
      completedAt: row.completed_at == null ? null : String(row.completed_at),
      error: row.error == null ? null : String(row.error),
      pagesCrawled: Number(row.pages_crawled),
      createdAt: String(row.created_at)
    };
  }

  private parseJsonArray(value: unknown): string[] {
    if (typeof value !== "string") return [];
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
    } catch {
      return [];
    }
  }

  private toValidationRun(row: Record<string, unknown>): ValidationRun {
    let issues: ValidationRun["issues"] = [];
    try {
      const parsed = JSON.parse(String(row.report_json));
      if (Array.isArray(parsed)) issues = parsed;
    } catch {
      issues = [];
    }
    return {
      id: String(row.id),
      reconstructionId: String(row.reconstruction_id),
      status: row.status as ValidationRun["status"],
      score: Number(row.score),
      issues,
      buildOutput: row.build_output == null ? null : String(row.build_output),
      createdAt: String(row.created_at),
      completedAt: row.completed_at == null ? null : String(row.completed_at)
    };
  }

  private toAiTask(row: Record<string, unknown>): AiTask {
    return {
      id: String(row.id),
      projectId: row.project_id == null ? null : String(row.project_id),
      taskType: row.task_type as AiTask["taskType"],
      status: row.status as AiTask["status"],
      promptSummary: String(row.prompt_summary),
      response: row.response == null ? null : String(row.response),
      inputTokens: Number(row.input_tokens),
      outputTokens: Number(row.output_tokens),
      createdAt: String(row.created_at),
      completedAt: row.completed_at == null ? null : String(row.completed_at),
      error: row.error == null ? null : String(row.error)
    };
  }

  addNotification(type: Notification["type"], title: string, message: string): Notification {
    const notification: Notification = {
      id: randomUUID(),
      type,
      title,
      message,
      createdAt: new Date().toISOString(),
      read: false
    };
    this.db.prepare(
      "INSERT INTO notifications (id, type, title, message, created_at, read) VALUES (?, ?, ?, ?, ?, 0)"
    ).run(notification.id, notification.type, notification.title, notification.message, notification.createdAt);
    return notification;
  }

  listNotifications(): Notification[] {
    const rows = this.db.prepare(
      "SELECT id, type, title, message, created_at, read FROM notifications ORDER BY created_at DESC"
    ).all();
    return rows.map((row) => ({
      id: String(row.id),
      type: row.type as Notification["type"],
      title: String(row.title),
      message: String(row.message),
      createdAt: String(row.created_at),
      read: Number(row.read) === 1
    }));
  }

  markNotificationRead(id: string): boolean {
    const result = this.db.prepare("UPDATE notifications SET read = 1 WHERE id = ?").run(id);
    return result.changes > 0;
  }

  getPlatformStatus(): PlatformStatus {
    const counts = (table: string) => Number(this.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()?.count ?? 0);
    const unreadNotifications = Number(this.db.prepare("SELECT COUNT(*) AS count FROM notifications WHERE read = 0").get()?.count ?? 0);
    return {
      projects: counts("projects"),
      crawlRuns: counts("crawl_runs"),
      reconstructionRuns: counts("reconstruction_runs"),
      validationRuns: counts("validation_runs"),
      aiTasks: counts("ai_tasks"),
      unreadNotifications
    };
  }

  private toReconstructionRun(row: Record<string, unknown>): ReconstructionRun {
    return {
      id: String(row.id),
      runId: String(row.run_id),
      status: row.status as ReconstructionRun["status"],
      framework: "react-vite",
      outputPath: row.output_path == null ? null : String(row.output_path),
      buildOutput: row.build_output == null ? null : String(row.build_output),
      error: row.error == null ? null : String(row.error),
      createdAt: String(row.created_at),
      completedAt: row.completed_at == null ? null : String(row.completed_at)
    };
  }
}
