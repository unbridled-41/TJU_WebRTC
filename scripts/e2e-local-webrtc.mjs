import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";

const appUrl = process.env.APP_URL ?? "http://127.0.0.1:5173";
const apiUrl = process.env.API_URL ?? "http://127.0.0.1:8000";
const chromePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const adaptiveMode = process.env.E2E_RULE === "1";
const aiMode = process.env.E2E_AI === "1";
const observeRtcMode = process.env.E2E_OBSERVERTC === "1";
const roomId = `e2e-room-${Date.now()}-${randomUUID().slice(0, 8)}`;
const strategy = aiMode ? "ai-qoe" : adaptiveMode ? "rule-qoe" : "default";

async function assertService(url, name) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${name} is not healthy: ${response.status}`);
  }
}

async function setRoom(page) {
  await page.getByLabel("房间").fill(roomId);
}

async function createBackendSession(label) {
  const response = await fetch(`${apiUrl}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      room_id: roomId,
      mode: "local",
      label,
      strategy,
      weak_profile: adaptiveMode || aiMode ? "mixed" : "off"
    })
  });
  if (!response.ok) {
    throw new Error(`Failed to create seed session: ${response.status}`);
  }
  return response.json();
}

async function seedStoredSession(page, sessionId) {
  await page.evaluate(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: `webrtc-qoe-session:${roomId}`, value: String(sessionId) }
  );
}

async function main() {
  await assertService(`${apiUrl}/api/health`, "backend");
  await assertService(appUrl, "frontend");

  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream"]
  });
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

  const staleSession = await createBackendSession("e2e stale session");
  await seedStoredSession(sender, staleSession.id);
  await seedStoredSession(receiver, staleSession.id);

  await setRoom(sender);
  await setRoom(receiver);

  if (adaptiveMode || aiMode) {
    await sender.getByLabel("控制策略").selectOption(strategy);
    await sender.getByLabel("弱网指标模拟").selectOption("mixed");
  }
  if (observeRtcMode) {
    await sender.getByLabel("监控增强").selectOption("observertc");
    await receiver.getByLabel("监控增强").selectOption("observertc");
  }

  await sender.getByRole("button", { name: "新建会话" }).click();
  await sender.waitForFunction(
    ({ key, staleId }) => window.localStorage.getItem(key) !== String(staleId),
    { key: `webrtc-qoe-session:${roomId}`, staleId: staleSession.id },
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

  await receiver.getByText("收到远端视频流").waitFor({ timeout: 10000 });
  await sender.getByText("连接状态：connected").waitFor({ timeout: 20000 });
  if (observeRtcMode) {
    await receiver.getByText("ObserveRTC sample").first().waitFor({ timeout: 15000 });
  }

  const qoeText = await receiver.locator(".gauge-value").innerText();
  if (qoeText === "--") {
    throw new Error("Receiver QoE gauge did not receive samples");
  }

  const sessionId = await sender.getByLabel("会话 ID").inputValue();
  const receiverSessionId = await receiver.getByLabel("会话 ID").inputValue();
  if (receiverSessionId !== sessionId) {
    throw new Error(`Sender and receiver used different sessions: sender=${sessionId}, receiver=${receiverSessionId}`);
  }

  if (adaptiveMode || aiMode) {
    const deadline = Date.now() + 20_000;
    let actions = [];
    while (Date.now() < deadline) {
      const actionsResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/control-actions`);
      actions = await actionsResponse.json();
      if (Array.isArray(actions) && actions.some((action) => action.strategy === strategy && action.from_level !== action.to_level)) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!Array.isArray(actions) || !actions.some((action) => action.strategy === strategy && action.from_level !== action.to_level)) {
      throw new Error(`${strategy} did not persist an adaptive quality-level change`);
    }
  }

  const statsResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/stats`);
  if (!statsResponse.ok) {
    throw new Error(`Stats API failed: ${statsResponse.status}`);
  }
  const stats = await statsResponse.json();
  if (!Array.isArray(stats) || stats.length === 0) {
    throw new Error("No stats samples were persisted");
  }
  const roles = new Set(stats.map((sample) => sample.role));
  if (!roles.has("sender") || !roles.has("receiver")) {
    throw new Error(`Shared session does not contain both sender and receiver samples: ${Array.from(roles).join(", ")}`);
  }

  await browser.close();

  if (errors.length > 0) {
    throw new Error(`Browser console errors:\n${errors.join("\n")}`);
  }

  console.log(
    JSON.stringify(
      {
        roomId,
        sessionId,
        persistedSamples: stats.length,
        receiverQoe: qoeText,
        adaptiveMode,
        aiMode,
        observeRtcMode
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
