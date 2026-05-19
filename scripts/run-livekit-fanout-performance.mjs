import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appUrl = process.env.APP_URL ?? "http://127.0.0.1:5173";
const apiUrl = process.env.API_URL ?? "http://127.0.0.1:8000";
const chromePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const durationMs = Math.max(5, Number(process.env.FANOUT_SECONDS ?? 30)) * 1000;
const receiverCount = Math.max(1, Number(process.env.FANOUT_RECEIVERS ?? 3));

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function timestampForPath() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

async function assertService(url, name) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${name} is not healthy: ${response.status}`);
  }
}

async function waitForSession(page) {
  await page.waitForFunction(
    () => {
      const input = Array.from(document.querySelectorAll("label")).find((label) => label.textContent?.includes("会话 ID"))?.querySelector("input");
      const value = Number(input?.value);
      return Number.isFinite(value) && value > 0;
    },
    null,
    { timeout: 10000 }
  );
  return page.getByLabel("会话 ID").inputValue();
}

async function configurePage(page, roomId) {
  await page.goto(appUrl);
  await page.getByLabel("房间").fill(roomId);
  await page.getByLabel("传输模式").selectOption("livekit");
  await page.getByLabel("控制策略").selectOption("default");
  await page.getByLabel("弱网指标模拟").selectOption("off");
}

async function main() {
  await assertService(`${apiUrl}/api/health`, "backend");
  const tokenResponse = await fetch(`${apiUrl}/api/livekit/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room_id: "fanout-probe", peer_id: "probe", role: "receiver" })
  });
  if (!tokenResponse.ok) {
    throw new Error(`LiveKit token endpoint is not ready: ${tokenResponse.status}`);
  }
  await assertService(appUrl, "frontend");

  const runDir = path.join(rootDir, "experiments", "performance-runs", `fanout-${timestampForPath()}`);
  await mkdir(runDir, { recursive: true });

  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream"]
  });

  const context = await browser.newContext();
  const sender = await context.newPage();
  const receivers = [];
  const errors = [];
  for (let index = 0; index < receiverCount; index += 1) {
    receivers.push(await context.newPage());
  }
  for (const page of [sender, ...receivers]) {
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
  }

  const roomId = `livekit-fanout-${Date.now()}-${randomUUID().slice(0, 8)}`;
  await configurePage(sender, roomId);
  for (const receiver of receivers) {
    await configurePage(receiver, roomId);
  }

  await sender.getByRole("button", { name: "新建会话" }).click();
  const sessionId = await waitForSession(sender);
  for (const receiver of receivers) {
    await receiver.waitForFunction(
      (expected) => {
        const input = Array.from(document.querySelectorAll("label")).find((label) => label.textContent?.includes("会话 ID"))?.querySelector("input");
        return input?.value === expected;
      },
      sessionId,
      { timeout: 10000 }
    );
  }

  await sender.getByRole("button", { name: "启动发送端" }).click();
  await sender.getByText("LiveKit 已发布本地视频 track").waitFor({ timeout: 30000 });
  for (const receiver of receivers) {
    await receiver.getByRole("button", { name: "启动接收端" }).click();
  }
  await Promise.all(
    receivers.map(async (receiver) => {
      await receiver.getByText("LiveKit 收到远端视频流").waitFor({ timeout: 30000 });
      await receiver.waitForFunction(
        () =>
          Array.from(document.querySelectorAll("video")).some((video) => {
            const element = video;
            return Boolean(element.srcObject) && element.readyState >= 2 && element.videoWidth > 0;
          }),
        null,
        { timeout: 30000 }
      );
    })
  );

  await delay(durationMs);

  const statsResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/stats?limit=100000`);
  const summaryResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/summary`);
  const csvResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/stats.csv`);
  const reportResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/report.md`);
  if (!statsResponse.ok || !summaryResponse.ok || !csvResponse.ok || !reportResponse.ok) {
    throw new Error(`Failed to export fanout run for session ${sessionId}`);
  }
  const stats = await statsResponse.json();
  const summary = await summaryResponse.json();
  const receiverPeers = new Set(stats.filter((sample) => sample.role === "receiver").map((sample) => sample.peer_id));
  const senderPeers = new Set(stats.filter((sample) => sample.role === "sender").map((sample) => sample.peer_id));
  if (receiverPeers.size < receiverCount || senderPeers.size < 1) {
    throw new Error(`Expected one sender and ${receiverCount} receivers, got sender=${senderPeers.size} receiver=${receiverPeers.size}`);
  }
  if (errors.length > 0) {
    throw new Error(`Browser console errors:\n${errors.join("\n")}`);
  }

  await writeFile(path.join(runDir, `fanout-session-${sessionId}-summary.json`), JSON.stringify(summary, null, 2), "utf8");
  await writeFile(path.join(runDir, `fanout-session-${sessionId}-stats.json`), JSON.stringify(stats, null, 2), "utf8");
  await writeFile(path.join(runDir, `fanout-session-${sessionId}-stats.csv`), await csvResponse.text(), "utf8");
  await writeFile(path.join(runDir, `fanout-session-${sessionId}-report.md`), await reportResponse.text(), "utf8");
  await writeFile(
    path.join(runDir, "summary.md"),
    [
      "# LiveKit SFU Fanout Performance Summary",
      "",
      `- Room: ${roomId}`,
      `- Session: ${sessionId}`,
      `- Receivers: ${receiverCount}`,
      `- Duration: ${durationMs / 1000}s`,
      `- Samples: ${summary.sample_count}`,
      `- Avg QoE: ${summary.avg_qoe}`,
      `- Avg RTT: ${summary.avg_rtt_ms} ms`,
      `- Avg jitter: ${summary.avg_jitter_ms} ms`,
      `- Avg loss: ${summary.avg_packet_loss_rate}`,
      `- Avg bitrate: ${summary.avg_receiving_bitrate ?? summary.avg_sending_bitrate} bps`,
      ""
    ].join("\n"),
    "utf8"
  );
  await writeFile(path.join(runDir, "manifest.json"), JSON.stringify({ roomId, sessionId, receiverCount, durationSeconds: durationMs / 1000, summary }, null, 2), "utf8");

  await browser.close();

  console.log(`\nFanout outputs written to: ${runDir}`);
  console.log(
    JSON.stringify(
      {
        roomId,
        sessionId,
        receiverCount,
        senderPeers: senderPeers.size,
        receiverPeers: receiverPeers.size,
        summary
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
