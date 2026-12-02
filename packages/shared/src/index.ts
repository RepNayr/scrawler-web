export type ProjectStatus = "draft" | "crawling" | "completed" | "failed";

export interface Project {
  id: string;
  name: string;
  targetUrl: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  name: string;
  targetUrl: string;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
  };
}

export type CrawlStatus = "pending" | "running" | "completed" | "failed" | "cancelled";

export interface CrawlRun {
  id: string;
  projectId: string;
  status: CrawlStatus;
  maxPages: number;
  maxDepth: number;
  startedAt: string | null;
  completedAt: string | null;
  error: string | null;
  pagesCrawled: number;
  createdAt: string;
}

export interface CrawledPage {
  id: string;
  runId: string;
  url: string;
  title: string;
  statusCode: number | null;
  crawlError: string | null;
  depth: number;
  htmlBytes: number;
  screenshotPath: string | null;
  crawledAt: string;
  domSnapshotPath: string | null;
  stylesheetUrls: string[];
  scriptUrls: string[];
  assetUrls: string[];
  extractedCss: string[];
  downloadedAssets: number;
}

export interface EvidenceRecord {
  id: string;
  reportId: string;
  kind: "observed" | "inferred";
  category: string;
  subject: string;
  detail: string;
  source: string;
  confidence: number;
  createdAt: string;
}

export interface AnalysisReport {
  id: string;
  runId: string;
  status: "completed";
  frameworkDetections: Array<{
    name: string;
    confidence: number;
    evidence: string[];
  }>;
  designTokens: {
    colors: string[];
    fonts: string[];
    fontSizes: string[];
    spacing: string[];
  };
  componentSummary: Array<{
    kind: string;
    count: number;
  }>;
  layoutSummary: {
    flexContainers: number;
    gridContainers: number;
  };
  createdAt: string;
  evidence: EvidenceRecord[];
}

export type ReconstructionStatus = "pending" | "building" | "completed" | "failed";

export interface ReconstructionRun {
  id: string;
  runId: string;
  status: ReconstructionStatus;
  framework: "react-vite";
  outputPath: string | null;
  buildOutput: string | null;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface StudioFile {
  path: string;
  size: number;
}

export interface StudioCheckpoint {
  id: string;
  reconstructionId: string;
  label: string;
  createdAt: string;
}

export type ValidationStatus = "pending" | "running" | "completed" | "failed";

export interface ValidationIssue {
  severity: "error" | "warning" | "info";
  category: "build" | "html" | "source" | "asset";
  message: string;
  evidence: string;
  suggestion: string;
}

export interface ValidationRun {
  id: string;
  reconstructionId: string;
  status: ValidationStatus;
  score: number;
  issues: ValidationIssue[];
  buildOutput: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AiProviderStatus {
  configured: boolean;
  provider: "disabled" | "openai-compatible";
  model: string | null;
  sharingEnabled: boolean;
  budgetTokens: number;
  usageTokens: number;
}

export type AiTaskStatus = "pending" | "completed" | "failed";

export interface AiTask {
  id: string;
  projectId: string | null;
  taskType: "explain" | "diagnose" | "plan";
  status: AiTaskStatus;
  promptSummary: string;
  response: string | null;
  inputTokens: number;
  outputTokens: number;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
}

export interface Notification {
  id: string;
  type: "info" | "success" | "warning";
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface PlatformStatus {
  projects: number;
  crawlRuns: number;
  reconstructionRuns: number;
  validationRuns: number;
  aiTasks: number;
  unreadNotifications: number;
}

export interface LocalAuthStatus {
  mode: "local-no-auth";
  authenticated: true;
  user: string;
  roles: string[];
  capabilities: string[];
  externalAuthentication: false;
  rbac: false;
}
