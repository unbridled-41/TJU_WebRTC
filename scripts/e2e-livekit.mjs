import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";

const appUrl = process.env.APP_URL ?? "http://127.0.0.1:5173";
const apiUrl = process.env.API_URL ?? "http://127.0.0.1:8000";
const chromePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const roomId = `livekit-e2e-${Date.now()}-${randomUUID().slice(0, 8)}`;

async function assertService(url, name) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${name} is not healthy: ${response.status}`);
  }
}

async function main() {
  await assertService(`${apiUrl}/api/health`, "backend");
  const tokenCheck = await fetch(`${apiUrl}/api/livekit/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room_id: roomId, peer_id: "probe", role: "receiver" })
  });
  if (!tokenCheck.ok) {
    throw new Error(`LiveKit token endpoint is not ready: ${tokenCheck.status} ${await tokenCheck.text()}`);
  }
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
  await sender.getByLabel("房间").fill(roomId);
  await receiver.getByLabel("房间").fill(roomId);
  await sender.getByLabel("传输模式").selectOption("livekit");
  await receiver.getByLabel("传输模式").selectOption("livekit");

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

  await sender.getByRole("button", { name: "启动发送端" }).click();
  await sender.getByText("LiveKit 已发布本地视频 track").waitFor({ timeout: 20000 });

  await receiver.getByRole("button", { name: "启动接收端" }).click();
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

  const sessionId = await sender.getByLabel("会话 ID").inputValue();
  const receiverSessionId = await receiver.getByLabel("会话 ID").inputValue();
  if (receiverSessionId !== sessionId) {
    throw new Error(`Sender and receiver used different sessions: sender=${sessionId}, receiver=${receiverSessionId}`);
  }

  const deadline = Date.now() + 20_000;
  let stats = [];
  while (Date.now() < deadline) {
    const statsResponse = await fetch(`${apiUrl}/api/sessions/${sessionId}/stats`);
    stats = await statsResponse.json();
    const roles = new Set(stats.map((sample) => sample.role));
    if (roles.has("sender") && roles.has("receiver")) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  const roles = new Set(stats.map((sample) => sample.role));
  if (!roles.has("sender") || !roles.has("receiver")) {
    throw new Error(`LiveKit session did not persist both roles: ${Array.from(roles).join(", ")}`);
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
        roles: Array.from(roles).sort()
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
