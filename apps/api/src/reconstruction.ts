import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { AnalysisReport, CrawledPage, ReconstructionRun } from "@extractor/shared";

export function createReconstructionRun(runId: string): ReconstructionRun {
  const now = new Date().toISOString();
  return {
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
}

export async function reconstructProject(
  reconstruction: ReconstructionRun,
  pages: CrawledPage[],
  analysis: AnalysisReport,
  baseDirectory: string
): Promise<{ outputPath: string; buildOutput: string }> {
  const outputPath = path.join(baseDirectory, "reconstructed", reconstruction.id);
  fs.mkdirSync(outputPath, { recursive: true });

  const primary = pages.find((page) => page.depth === 0) ?? pages[0];
  const title = primary?.title || "Reconstructed Frontend";
  const sourceUrl = primary?.url || "unknown";
  const colors = analysis.designTokens.colors;
  const primaryColor = colors.find((color) => /^#/.test(color)) ?? colors[0] ?? "#6f86a8";
  const font = analysis.designTokens.fonts[0]?.replaceAll('"', "") ?? "Inter, system-ui, sans-serif";

  fs.writeFileSync(path.join(outputPath, "package.json"), JSON.stringify({
    name: `reconstructed-${reconstruction.id.slice(0, 8)}`,
    private: true,
    type: "module",
    scripts: {
      dev: "vite",
      build: "tsc -b && vite build"
    },
    dependencies: {
      "@vitejs/plugin-react": "^4.3.4",
      react: "^18.3.1",
      "react-dom": "^18.3.1",
      vite: "^6.0.5"
    },
    devDependencies: {
      "@types/react": "^18.3.18",
      "@types/react-dom": "^18.3.5",
      typescript: "^5.7.2"
    }
  }, null, 2));
  fs.writeFileSync(path.join(outputPath, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      target: "ES2022",
      useDefineForClassFields: true,
      lib: ["ES2022", "DOM", "DOM.Iterable"],
      skipLibCheck: true,
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
      strict: true,
      module: "ESNext",
      moduleResolution: "Bundler",
      noEmit: true,
      jsx: "react-jsx"
    },
    include: ["src"]
  }, null, 2));
  fs.writeFileSync(path.join(outputPath, "vite.config.ts"), `import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\n\nexport default defineConfig({ plugins: [react()] });\n`);
  fs.mkdirSync(path.join(outputPath, "src"), { recursive: true });
  fs.writeFileSync(path.join(outputPath, "index.html"), `<!doctype html>\n<html lang="en">\n  <head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeHtml(title)}</title></head>\n  <body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body>\n</html>\n`);
  fs.writeFileSync(path.join(outputPath, "src", "main.tsx"), `import React from "react";\nimport ReactDOM from "react-dom/client";\nimport App from "./App";\nimport "./styles.css";\n\nReactDOM.createRoot(document.getElementById("root")!).render(\n  <React.StrictMode><App /></React.StrictMode>\n);\n`);
  fs.writeFileSync(path.join(outputPath, "src", "App.tsx"), `export default function App() {\n  return (\n    <main>\n      <p className="label">Reconstruction preview</p>\n      <h1>${escapeHtml(title)}</h1>\n      <p>Evidence-based reconstruction of <a href=${JSON.stringify(sourceUrl)} target="_blank" rel="noreferrer">${escapeHtml(sourceUrl)}</a></p>\n      <section className="observed\">\n        <span>${analysis.componentSummary.length} component types observed</span>\n        <span>${analysis.designTokens.colors.length} colors observed</span>\n      </section>\n      ${pages.length > 1 ? `<nav aria-label="Discovered pages">${pages.slice(0, 8).map((page) => `<a href={${JSON.stringify(page.url)}} target="_blank" rel="noreferrer">${escapeHtml(page.title)}</a>`).join("\n        ")}</nav>` : ""}
    </main>\n  );\n}\n`);
  fs.writeFileSync(path.join(outputPath, "src", "styles.css"), `:root { font-family: ${font}; color: #e8ebef; background: #0b0d10; }\n* { box-sizing: border-box; }\nbody { margin: 0; min-width: 320px; min-height: 100vh; }\nmain { max-width: 880px; margin: 0 auto; padding: 12vh 28px; }\n.label { color: ${primaryColor}; font-size: 12px; text-transform: uppercase; letter-spacing: .12em; }\nh1 { max-width: 620px; font-size: clamp(38px, 8vw, 72px); line-height: 1; letter-spacing: -.05em; }\np { color: #9ca3ad; }\na { color: #86a9df; }\n.observed { display: flex; gap: 8px; margin-top: 28px; }\n.observed span, nav a { border: 1px solid #252a32; border-radius: 8px; background: #12151a; padding: 10px 12px; }\nnav { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 24px; }\n`);
  fs.writeFileSync(path.join(outputPath, "PROVENANCE.md"), `# Reconstruction provenance\n\n- Source: ${sourceUrl}\n- Framework: React + Vite\n- Generation: observable crawl and analysis evidence\n- Pixel-perfect equivalence is not guaranteed\n- Backend-dependent behavior is not reproduced\n`);

  const buildOutput = await runBuild(outputPath);
  return { outputPath, buildOutput };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function runBuild(directory: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    const shell = process.platform === "win32";
    const child = spawn(npm, ["install", "--ignore-scripts"], {
      cwd: directory,
      env: process.env,
      shell,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk.toString(); });
    child.stderr.on("data", (chunk) => { output += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (installCode) => {
      if (installCode !== 0) {
        reject(new Error(output.slice(-4000) || "Dependency installation failed"));
        return;
      }
      const build = spawn(npm, ["run", "build"], {
        cwd: directory,
        env: process.env,
        shell,
        stdio: ["ignore", "pipe", "pipe"]
      });
      let buildOutput = "";
      build.stdout.on("data", (chunk) => { buildOutput += chunk.toString(); });
      build.stderr.on("data", (chunk) => { buildOutput += chunk.toString(); });
      build.on("error", reject);
      build.on("close", (buildCode) => {
        if (buildCode === 0) resolve(buildOutput.slice(-4000));
        else reject(new Error(buildOutput.slice(-4000) || "Reconstruction build failed"));
      });
    });
  });
}
