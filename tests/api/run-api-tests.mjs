import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const reportDir = path.resolve("tests/api/reports");
fs.mkdirSync(reportDir, { recursive: true });

const startedAt = new Date().toISOString();
const result = spawnSync(
  process.execPath,
  ["--test", "--test-reporter=tap", "tests/api/*.test.mjs"],
  { encoding: "utf8" },
);

const output = (result.stdout || "") + (result.stderr || "");
console.log(output);

const passCount = (output.match(/^ok \d+/gm) || []).length;
const failCount = (output.match(/^not ok \d+/gm) || []).length;
const skipCount = (output.match(/# SKIP/gm) || []).length;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>HMS API Automation Report</title>
  <style>
    body { font-family: Segoe UI, Arial, sans-serif; margin: 24px; color: #1f2937; }
    h1 { color: #0f172a; }
    .summary { display: flex; gap: 16px; margin-bottom: 20px; }
    .card { padding: 12px 18px; border-radius: 8px; background: #f1f5f9; font-weight: 600; }
    pre { background: #0f172a; color: #e2e8f0; padding: 16px; border-radius: 8px; overflow-x: auto; }
  </style>
</head>
<body>
  <h1>HMS API Automation Test Report</h1>
  <p>Executed at: ${startedAt}</p>
  <div class="summary">
    <div class="card">Passed (incl. Skipped): ${passCount}</div>
    <div class="card">Skipped (DB Blocked): ${skipCount}</div>
    <div class="card">Failed: ${failCount}</div>
  </div>
  <h2>TAP Execution Log</h2>
  <pre>${output.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</pre>
</body>
</html>`;

fs.writeFileSync(path.join(reportDir, "api-report.html"), html, "utf8");
console.log(`\nHTML report written to: ${path.join(reportDir, "api-report.html")}`);
process.exit(result.status ?? 0);
