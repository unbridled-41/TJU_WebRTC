import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appUrl = process.env.APP_URL ?? "http://127.0.0.1:5173";
const apiUrl = process.env.API_URL ?? "http://127.0.0.1:8000";
const chromePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const durationMs = Math.max(5, Number(process.env.PERF_SECONDS ?? 30)) * 1000;
const repeats = Math.max(1, Number(process.env.PERF_REPEATS ?? 1));
const transports = (process.env.PERF_TRANSPORTS ?? "p2p,livekit")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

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

function format(value, digits = 2) {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) : "";
}

function formatPercent(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "";
}

function formatMbps(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${(value / 1_000_000).toFixed(3)} Mbps` : "";
}

async function assertService(url, name) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${name} is not healthy: ${response.status}`);
  }
}

function toSummaryCsv(rows) {
  const columns = [
    "transport",
    "repeat",
    "session_id",
    "sample_count",
    "avg_qoe",
    "min_qoe",
    "poor_time_ratio",
    "avg_rtt_ms",
    "avg_jitter_ms",
    "avg_packet_loss_rate",
    "avg_sending_bitrate",
    "avg_receiving_bitrate",
    "avg_fps",
    "duration_s"
  ];
  return [columns.join(","), ...rows.map((row) => columns.map((column) => csvEscape(row[column])).join(","))].join("\n") + "\n";
}

function toSummaryMarkdown(rows) {
  const lines = [
    "# P2P vs LiveKit SFU Performance Summary",
    "",
    `- App URL: ${appUrl}`,
    `- API URL: ${apiUrl}`,
    `- Duration per run: ${durationMs / 1000}s`,
    `- Repeats: ${repeats}`,
    "",
    "| Transport | Session | Samples | Avg QoE | Min QoE | Poor Ratio | Avg RTT | Avg Jitter | Avg Loss | Avg Bitrate | Avg FPS |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|"
  ];
  for (const row of rows) {
    const bitrate = row.avg_receiving_bitrate ?? row.avg_sending_bitrate;
    lines.push(
      `| ${row.transport} | ${row.session_id} | ${row.sample_count} | ${format(row.avg_qoe, 1)} | ${format(row.min_qoe, 1)} | ${formatPercent(row.poor_time_ratio)} | ${format(row.avg_rtt_ms, 0)} ms | ${format(row.avg_jitter_ms, 1)} ms | ${formatPercent(row.avg_packet_loss_rate)} | ${formatMbps(bitrate)} | ${format(row.avg_fps, 2)} |`
    );
  }
  lines.push("");
  const p2p = rows.find((row) => row.transport === "p2p");
  const livekit = rows.find((row) => row.transport === "livekit");
  if (p2p && livekit) {
    lines.push("## Delta");
    lines.push("");
    lines.push(`- Avg QoE: ${format(livekit.avg_qoe - p2p.avg_qoe, 2)}`);
    lines.push(`- Avg RTT: ${format(livekit.avg_rtt_ms - p2p.avg_rtt_ms, 2)} ms`);
    lines.push(`- Avg jitter: ${format(livekit.avg_jitter_ms - p2p.avg_jitter_ms, 2)} ms`);
    lines.push(`- Avg bitrate: ${format((livekit.avg_receiving_bitrate ?? livekit.avg_sending_bitrate ?? 0) - (p2p.avg_receiving_bitrate ?? p2p.avg_sending_bitrate ?? 0), 2)} bps`);
    lines.push("");
  }
  return lines.join("\n");
}

async function createRun(browser, transport, repeat, runDir) {
  const roomId = `perf-${transport}-${Date.now()}-${randomUUID().slice(0, 8)}`;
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
  await sender.getByLabel("传输模式").selectOption(transport);
  await receiver.getByLabel("传输模式").selectOption(transport);
  await sender.getByLabel("控制策略").selectOption("default");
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
  const sessionId = await sender.getByLabel("会话 ID").inputValue();

  await sender.getByRole("button", { name: "启动发送端" }).click();
  if (transport === "livekit") {
    await sender.getByText("LiveKit 已发布本地视频 track").waitFor({ timeout: 30000 });
  } else {
    await sender.getByText("Role: 发送端").waitFor({ timeout: 10000 });
  }

  await receiver.getByRole("button", { name: "启动接收端" }).click();
  if (transport === "livekit") {
    await receiver.getByText("LiveKit 收到远端视频流").waitFor({ timeout: 30000 });
  } else {
    await receiver.getByText("收到远端视频流").waitFor({ timeout: 20000 });
  }

  await receiver.waitForFunction(
    () =>
      Array.from(document.querySelectorAll("video")).some((video) => {
        const element = video;
        return Boolean(element.srcObject) && element.readyState >= 2 && element.videoWidth > 0;
      }),
    null,
    { timeout: 30000 }
  );

  await delay(durationMs);

  const statsResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/stats?limit=100000`);
  const summaryResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/summary`);
  const csvResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/stats.csv`);
  const reportResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/report.md`);
  if (!statsResponse.ok || !summaryResponse.ok || !csvResponse.ok || !reportResponse.ok) {
    throw new Error(`Failed to export performance run for session ${sessionId}`);
  }

  const stats = await statsResponse.json();
  const roles = new Set(stats.map((sample) => sample.role));
  if (!roles.has("sender") || !roles.has("receiver")) {
    throw new Error(`Session ${sessionId} does not contain both sender and receiver stats: ${Array.from(roles).join(", ")}`);
  }
  if (errors.length > 0) {
    throw new Error(`Browser console errors:\n${errors.join("\n")}`);
  }

  const summary = await summaryResponse.json();
  const prefix = `${transport}-repeat-${repeat}-session-${sessionId}`;
  await writeFile(path.join(runDir, `${prefix}-summary.json`), JSON.stringify(summary, null, 2), "utf8");
  await writeFile(path.join(runDir, `${prefix}-stats.json`), JSON.stringify(stats, null, 2), "utf8");
  await writeFile(path.join(runDir, `${prefix}-stats.csv`), await csvResponse.text(), "utf8");
  await writeFile(path.join(runDir, `${prefix}-report.md`), await reportResponse.text(), "utf8");

  await context.close();
  return { transport, repeat, ...summary };
}

async function main() {
  await assertService(`${apiUrl}/api/health`, "backend");
  const needsLiveKit = transports.includes("livekit");
  if (needsLiveKit) {
    const response = await fetch(`${apiUrl}/api/livekit/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ room_id: "perf-probe", peer_id: "probe", role: "receiver" })
    });
    if (!response.ok) {
      throw new Error(`LiveKit token endpoint is not ready: ${response.status} ${await response.text()}`);
    }
  }
  await assertService(appUrl, "frontend");

  const runDir = path.join(rootDir, "experiments", "performance-runs", timestampForPath());
  await mkdir(runDir, { recursive: true });

  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream"]
  });

  const rows = [];
  try {
    for (const transport of transports) {
      if (!["p2p", "livekit"].includes(transport)) {
        throw new Error(`Unknown transport: ${transport}`);
      }
      for (let repeat = 1; repeat <= repeats; repeat += 1) {
        console.log(`Running ${transport} repeat ${repeat}/${repeats} for ${durationMs / 1000}s...`);
        const row = await createRun(browser, transport, repeat, runDir);
        rows.push(row);
        console.log(`  session=${row.session_id} samples=${row.sample_count} avg_qoe=${row.avg_qoe} avg_rtt=${row.avg_rtt_ms}`);
      }
    }
  } finally {
    await browser.close();
  }

  await writeFile(path.join(runDir, "summary.csv"), toSummaryCsv(rows), "utf8");
  await writeFile(path.join(runDir, "summary.md"), toSummaryMarkdown(rows), "utf8");
  await writeFile(path.join(runDir, "manifest.json"), JSON.stringify({ appUrl, apiUrl, durationSeconds: durationMs / 1000, repeats, transports, rows }, null, 2), "utf8");

  console.log(`\nPerformance outputs written to: ${runDir}`);
  console.log(JSON.stringify(rows, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
