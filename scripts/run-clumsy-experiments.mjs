import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appUrl = process.env.APP_URL ?? "http://127.0.0.1:5173";
const apiUrl = process.env.API_URL ?? "http://127.0.0.1:8000";
const chromePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const clumsyPath = process.env.CLUMSY_PATH ?? path.join(rootDir, "tools", "clumsy-0.3-win64-a", "clumsy.exe");
const durationMs = Math.max(5, Number(process.env.EXPERIMENT_SECONDS ?? 30)) * 1000;
const loopbackFilter = process.env.CLUMSY_FILTER ?? "udp and outbound and loopback";
const strategies = (process.env.EXPERIMENT_STRATEGIES ?? "default,fixed-l3,rule-qoe")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const profileSelection = (process.env.CLUMSY_PROFILES ?? "baseline,delay-200,loss-5,mixed")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

const profiles = {
  baseline: {
    id: "baseline",
    label: "Baseline no clumsy",
    args: []
  },
  "delay-200": {
    id: "delay-200",
    label: "Clumsy delay 200ms",
    args: ["--filter", loopbackFilter, "--lag", "on", "--lag-outbound", "on", "--lag-inbound", "off", "--lag-time", "200"]
  },
  "loss-5": {
    id: "loss-5",
    label: "Clumsy packet loss 5%",
    args: ["--filter", loopbackFilter, "--drop", "on", "--drop-outbound", "on", "--drop-inbound", "off", "--drop-chance", "5.0"]
  },
  mixed: {
    id: "mixed",
    label: "Clumsy mixed delay/loss/bandwidth",
    args: [
      "--filter",
      loopbackFilter,
      "--lag",
      "on",
      "--lag-outbound",
      "on",
      "--lag-inbound",
      "off",
      "--lag-time",
      "250",
      "--drop",
      "on",
      "--drop-outbound",
      "on",
      "--drop-inbound",
      "off",
      "--drop-chance",
      "5.0",
      "--bandwidth",
      "on",
      "--bandwidth-bandwidth",
      "150"
    ]
  }
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function timestampForPath() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function csvEscape(value) {
  if (value === undefined || value === null) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toSummaryCsv(rows) {
  const columns = [
    "profile",
    "strategy",
    "session_id",
    "sample_count",
    "action_count",
    "avg_qoe",
    "min_qoe",
    "poor_time_ratio",
    "avg_rtt_ms",
    "avg_jitter_ms",
    "avg_packet_loss_rate",
    "avg_sending_bitrate",
    "avg_receiving_bitrate",
    "duration_s"
  ];
  return [columns.join(","), ...rows.map((row) => columns.map((column) => csvEscape(row[column])).join(","))].join("\n") + "\n";
}

function toSummaryMarkdown(rows) {
  const lines = [
    "# Clumsy Real Weak-Network Experiment Summary",
    "",
    `- App URL: ${appUrl}`,
    `- API URL: ${apiUrl}`,
    `- Duration per run: ${durationMs / 1000}s`,
    `- Clumsy filter: \`${loopbackFilter}\``,
    "",
    "| Profile | Strategy | Session | Samples | Actions | Avg QoE | Min QoE | Poor Ratio | Avg RTT | Avg Loss | Avg Bitrate |",
    "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|"
  ];
  for (const row of rows) {
    const bitrate = row.avg_receiving_bitrate ?? row.avg_sending_bitrate;
    lines.push(
      `| ${row.profile} | ${row.strategy} | ${row.session_id} | ${row.sample_count} | ${row.action_count} | ${format(row.avg_qoe, 1)} | ${format(row.min_qoe, 1)} | ${formatPercent(row.poor_time_ratio)} | ${format(row.avg_rtt_ms, 0)} ms | ${formatPercent(row.avg_packet_loss_rate)} | ${formatMbps(bitrate)} |`
    );
  }
  lines.push("");
  return lines.join("\n");
}

function format(value, digits) {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) : "";
}

function formatPercent(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "";
}

function formatMbps(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${(value / 1_000_000).toFixed(2)} Mbps` : "";
}

async function assertService(url, name) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${name} is not healthy: ${response.status}`);
  }
}

async function startClumsy(profile) {
  if (profile.args.length === 0) {
    return { active: false, stop: async () => {} };
  }

  const child = spawn(clumsyPath, profile.args, {
    cwd: path.dirname(clumsyPath),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (chunk) => {
    stdout += chunk.toString();
  });
  child.stderr?.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  const exitPromise = new Promise((resolve) => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
  const earlyExit = await Promise.race([exitPromise, delay(2500).then(() => null)]);
  if (earlyExit) {
    throw new Error(
      `clumsy exited before the experiment could start. code=${earlyExit.code} signal=${earlyExit.signal}\nstdout=${stdout}\nstderr=${stderr}\nTry running PowerShell as Administrator.`
    );
  }
  return {
    active: true,
    stop: async () => {
      if (!child.killed) {
        child.kill();
      }
      await Promise.race([exitPromise, delay(2000)]);
    }
  };
}

async function runBrowserSession(browser, profile, strategy, runDir) {
  const roomId = `clumsy-${profile.id}-${strategy}-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const context = await browser.newContext();
  const sender = await context.newPage();
  const receiver = await context.newPage();
  const errors = [];

  for (const page of [sender, receiver]) {
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
  }

  await sender.goto(appUrl);
  await receiver.goto(appUrl);
  await sender.getByLabel("房间").fill(roomId);
  await receiver.getByLabel("房间").fill(roomId);
  await sender.getByLabel("控制策略").selectOption(strategy);
  await sender.getByLabel("弱网指标模拟").selectOption("off");
  await sender.getByRole("button", { name: "新建会话" }).click();

  await sender.waitForFunction(
    () => {
      const input = Array.from(document.querySelectorAll("label")).find((label) => label.textContent?.includes("会话 ID"))?.querySelector("input");
      const value = Number(input?.value);
      return Number.isFinite(value) && value > 0;
    },
    null,
    { timeout: 10000 }
  );
  const sessionId = await sender.getByLabel("会话 ID").inputValue({ timeout: 10000 });
  await receiver.waitForFunction(
    (expected) => {
      const input = Array.from(document.querySelectorAll("label")).find((label) => label.textContent?.includes("会话 ID"))?.querySelector("input");
      return input?.value === expected;
    },
    sessionId,
    { timeout: 10000 }
  );

  await sender.getByRole("button", { name: "启动发送端" }).click();
  await sender.getByText("Role: 发送端").waitFor({ timeout: 10000 });
  await receiver.getByRole("button", { name: "启动接收端" }).click();
  await receiver.getByText("Role: 接收端").waitFor({ timeout: 10000 });

  await receiver.waitForFunction(
    () =>
      Array.from(document.querySelectorAll("video")).some((video) => {
        const element = video;
        return Boolean(element.srcObject) && element.readyState >= 2 && element.videoWidth > 0;
      }),
    null,
    { timeout: 20000 }
  );

  await delay(durationMs);

  const statsResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/stats?limit=100000`);
  const summaryResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/summary`);
  const actionsResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/control-actions`);
  const csvResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/stats.csv`);
  const reportResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/report.md`);
  if (!statsResponse.ok || !summaryResponse.ok || !actionsResponse.ok || !csvResponse.ok || !reportResponse.ok) {
    throw new Error(`Export failed for session ${sessionId}`);
  }

  const stats = await statsResponse.json();
  const roles = new Set(stats.map((sample) => sample.role));
  if (!roles.has("sender") || !roles.has("receiver")) {
    throw new Error(`Session ${sessionId} does not contain both sender and receiver samples`);
  }
  if (errors.length > 0) {
    throw new Error(`Browser console errors:\n${errors.join("\n")}`);
  }

  const summary = await summaryResponse.json();
  const actions = await actionsResponse.json();
  const prefix = `${profile.id}-${strategy}-session-${sessionId}`;
  await writeFile(path.join(runDir, `${prefix}-summary.json`), JSON.stringify(summary, null, 2), "utf8");
  await writeFile(path.join(runDir, `${prefix}-stats.json`), JSON.stringify(stats, null, 2), "utf8");
  await writeFile(path.join(runDir, `${prefix}-actions.json`), JSON.stringify(actions, null, 2), "utf8");
  await writeFile(path.join(runDir, `${prefix}-stats.csv`), await csvResponse.text(), "utf8");
  await writeFile(path.join(runDir, `${prefix}-report.md`), await reportResponse.text(), "utf8");

  await context.close();
  return { profile: profile.id, strategy, ...summary };
}

async function main() {
  await assertService(`${apiUrl}/api/health`, "backend");
  await assertService(appUrl, "frontend");

  const selectedProfiles = profileSelection.map((id) => {
    const profile = profiles[id];
    if (!profile) throw new Error(`Unknown clumsy profile: ${id}`);
    return profile;
  });

  const runDir = path.join(rootDir, "experiments", "clumsy-runs", timestampForPath());
  await mkdir(runDir, { recursive: true });

  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream"]
  });

  const rows = [];
  try {
    for (const profile of selectedProfiles) {
      console.log(`\n=== Profile: ${profile.id} (${profile.label}) ===`);
      const clumsy = await startClumsy(profile);
      try {
        for (const strategy of strategies) {
          console.log(`Running ${profile.id} / ${strategy} for ${durationMs / 1000}s...`);
          const row = await runBrowserSession(browser, profile, strategy, runDir);
          rows.push(row);
          console.log(`  session=${row.session_id} samples=${row.sample_count} avg_qoe=${row.avg_qoe}`);
        }
      } finally {
        await clumsy.stop();
      }
    }
  } finally {
    await browser.close();
  }

  await writeFile(path.join(runDir, "summary.csv"), toSummaryCsv(rows), "utf8");
  await writeFile(path.join(runDir, "summary.md"), toSummaryMarkdown(rows), "utf8");
  await writeFile(
    path.join(runDir, "manifest.json"),
    JSON.stringify(
      {
        appUrl,
        apiUrl,
        clumsyPath,
        clumsyFilter: loopbackFilter,
        durationSeconds: durationMs / 1000,
        strategies,
        profiles: selectedProfiles.map((profile) => ({ id: profile.id, label: profile.label, args: profile.args })),
        rows
      },
      null,
      2
    ),
    "utf8"
  );

  console.log(`\nExperiment outputs written to: ${runDir}`);
  console.log(JSON.stringify(rows, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
