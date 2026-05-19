import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.join(rootDir, "experiments", "clumsy-runs", process.env.AI_REPLAY_SOURCE ?? "20260510-105812");
const runDir = path.join(rootDir, "experiments", "ai-runs", timestampForPath());

const profiles = ["baseline", "delay-200", "loss-5", "mixed"];
const defaultStats = {
  baseline: "baseline-default-session-73-stats.csv",
  "delay-200": "delay-200-default-session-76-stats.csv",
  "loss-5": "loss-5-default-session-79-stats.csv",
  mixed: "mixed-default-session-82-stats.csv"
};

const qualityLevels = ["L0", "L1", "L2", "L3", "L4"];
const aiWindowSize = 8;

const aiSceneProfiles = {
  normal: { qoeAvg: 68, rttAvg: 5, jitterAvg: 5, lossAvg: 0, fpsAvg: 1.2, bitrateAvg: 20_000 },
  delay: { qoeAvg: 48, rttAvg: 430, jitterAvg: 15, lossAvg: 0, fpsAvg: 1.1, bitrateAvg: 20_000 },
  loss: { qoeAvg: 66, rttAvg: 3, jitterAvg: 6, lossAvg: 0.05, fpsAvg: 2.5, bitrateAvg: 150_000 },
  bandwidth: { qoeAvg: 52, rttAvg: 80, jitterAvg: 45, lossAvg: 0.01, fpsAvg: 12, bitrateAvg: 45_000 },
  mixed: { qoeAvg: 30, rttAvg: 535, jitterAvg: 145, lossAvg: 0.06, fpsAvg: 1.1, bitrateAvg: 180_000 }
};

function timestampForPath() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const headers = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = splitCsvLine(line);
    const row = {};
    headers.forEach((header, index) => {
      row[header] = values[index] ?? "";
    });
    return row;
  });
}

function splitCsvLine(line) {
  const result = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"' && line[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      result.push(value);
      value = "";
    } else {
      value += char;
    }
  }
  result.push(value);
  return result;
}

function sampleFromRow(row) {
  return {
    timestamp: Number(row.timestamp),
    role: row.role,
    qoe_score: numberOrUndefined(row.qoe_score),
    packet_loss_rate: numberOrUndefined(row.packet_loss_rate),
    rtt_ms: numberOrUndefined(row.rtt_ms),
    jitter_ms: numberOrUndefined(row.jitter_ms),
    fps: numberOrUndefined(row.fps),
    sending_bitrate: numberOrUndefined(row.sending_bitrate),
    receiving_bitrate: numberOrUndefined(row.receiving_bitrate)
  };
}

function numberOrUndefined(value) {
  if (value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function metric(sample, key, fallback = 0) {
  const value = sample[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function average(values, fallback) {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return fallback;
  return finite.reduce((sum, value) => sum + value, 0) / finite.length;
}

function trend(values) {
  if (values.length < 2) return 0;
  const split = Math.max(1, Math.floor(values.length / 2));
  const head = average(values.slice(0, split), values[0] ?? 0);
  const tail = average(values.slice(split), values.at(-1) ?? head);
  return tail - head;
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function levelIndex(level) {
  return qualityLevels.indexOf(level);
}

function stepLevel(level, delta) {
  return qualityLevels[Math.max(0, Math.min(qualityLevels.length - 1, levelIndex(level) + delta))];
}

function lowerLevel(target, current) {
  return levelIndex(target) < levelIndex(current);
}

function higherLevel(target, current) {
  return levelIndex(target) > levelIndex(current);
}

function decideRule(sample, state, now) {
  const qoe = metric(sample, "qoe_score", 100);
  const loss = metric(sample, "packet_loss_rate", 0);
  const rtt = metric(sample, "rtt_ms", 0);
  const jitter = metric(sample, "jitter_ms", 0);
  const fps = metric(sample, "fps", 30);
  const elapsed = now - state.lastActionAt;

  if ((qoe < 50 || loss > 0.05 || rtt > 350) && elapsed >= 6000) {
    return { nextLevelId: stepLevel(state.currentLevelId, -2), reason: "severe" };
  }
  if ((qoe < 70 || loss > 0.02 || rtt > 220 || jitter > 80 || fps < 18) && elapsed >= 4000) {
    return { nextLevelId: stepLevel(state.currentLevelId, -1), reason: "degraded" };
  }
  return {};
}

function distanceToProfile(snapshot, scene) {
  const profile = aiSceneProfiles[scene];
  return (
    ((snapshot.rttAvg - profile.rttAvg) / 600) ** 2 * 3.5 +
    ((snapshot.jitterAvg - profile.jitterAvg) / 200) ** 2 * 2.5 +
    ((snapshot.lossAvg - profile.lossAvg) / 0.12) ** 2 * 3 +
    ((snapshot.qoeAvg - profile.qoeAvg) / 100) ** 2 * 1.5 +
    ((snapshot.fpsAvg - profile.fpsAvg) / 30) ** 2 * 0.5 +
    ((snapshot.bitrateAvg - profile.bitrateAvg) / 300_000) ** 2 * 0.4
  );
}

function classifyScene(snapshot) {
  if (snapshot.rttAvg > 250 && snapshot.lossAvg < 0.015 && snapshot.jitterAvg < 70) return "delay";
  if (snapshot.rttAvg > 250 && (snapshot.lossAvg >= 0.015 || snapshot.jitterAvg >= 70)) return "mixed";
  if (snapshot.lossAvg > 0.02 && snapshot.rttAvg < 150) return "loss";
  return Object.keys(aiSceneProfiles)
    .map((scene) => ({ scene, distance: distanceToProfile(snapshot, scene) }))
    .sort((a, b) => a.distance - b.distance)[0].scene;
}

function aiSnapshot(history) {
  const values = (key, fallback) => {
    const result = history.map((sample) => sample[key]).filter((value) => typeof value === "number" && Number.isFinite(value));
    return result.length > 0 ? result : [fallback];
  };
  const qoeValues = values("qoe_score", 100);
  const rttValues = values("rtt_ms", 0);
  const jitterValues = values("jitter_ms", 0);
  const lossValues = values("packet_loss_rate", 0);
  const fpsValues = values("fps", 30);
  const bitrateValues = history
    .map((sample) => {
      if (typeof sample.receiving_bitrate === "number" && Number.isFinite(sample.receiving_bitrate)) return sample.receiving_bitrate;
      if (typeof sample.sending_bitrate === "number" && Number.isFinite(sample.sending_bitrate)) return sample.sending_bitrate;
      return undefined;
    })
    .filter((value) => typeof value === "number" && Number.isFinite(value));
  const snapshot = {
    qoeAvg: average(qoeValues, 100),
    rttAvg: average(rttValues, 0),
    jitterAvg: average(jitterValues, 0),
    lossAvg: average(lossValues, 0),
    fpsAvg: average(fpsValues, 30),
    bitrateAvg: average(bitrateValues, 0)
  };
  const predictedQoe = clamp(
    snapshot.qoeAvg + trend(qoeValues) * 1.2 - Math.max(0, trend(rttValues)) / 25 - Math.max(0, trend(jitterValues)) / 12 - Math.max(0, trend(lossValues)) * 250
  );
  return { ...snapshot, predictedQoe, scene: classifyScene(snapshot) };
}

function decideAi(sample, state, history, now) {
  const nextHistory = [...history, sample].slice(-aiWindowSize);
  const snapshot = aiSnapshot(nextHistory);
  const elapsed = now - state.lastActionAt;
  let nextLevelId;

  if (nextHistory.length < 5) {
    return { nextLevelId, history: nextHistory, snapshot };
  }

  if (snapshot.scene === "delay") {
    if (higherLevel("L3", state.currentLevelId) && elapsed >= 8000 && snapshot.lossAvg < 0.01) {
      nextLevelId = stepLevel(state.currentLevelId, 1);
    }
  } else if (snapshot.scene === "loss" && elapsed >= 4000) {
    const target = snapshot.lossAvg > 0.07 || snapshot.predictedQoe < 45 ? "L1" : "L2";
    if (lowerLevel(target, state.currentLevelId)) nextLevelId = target;
  } else if (snapshot.scene === "mixed" && elapsed >= 4000) {
    const target = snapshot.predictedQoe < 25 || snapshot.lossAvg > 0.12 ? "L0" : snapshot.predictedQoe < 45 || snapshot.jitterAvg > 100 || snapshot.lossAvg > 0.04 ? "L1" : "L2";
    if (lowerLevel(target, state.currentLevelId)) nextLevelId = target;
  } else if (snapshot.scene === "bandwidth" && elapsed >= 4000) {
    const target = snapshot.predictedQoe < 45 || snapshot.fpsAvg < 12 ? "L1" : "L2";
    if (lowerLevel(target, state.currentLevelId)) nextLevelId = target;
  }

  return { nextLevelId, history: nextHistory, snapshot };
}

function replay(samples, mode) {
  const state = { currentLevelId: "L3", lastActionAt: 0 };
  let history = [];
  const actions = [];
  const scenes = {};

  for (const sample of samples.filter((item) => item.role === "sender" || item.role === "receiver")) {
    const now = sample.timestamp;
    if (!Number.isFinite(now)) continue;
    const decision = mode === "ai" ? decideAi(sample, state, history, now) : decideRule(sample, state, now);
    if (mode === "ai") {
      history = decision.history;
      scenes[decision.snapshot.scene] = (scenes[decision.snapshot.scene] ?? 0) + 1;
    }
    if (decision.nextLevelId && decision.nextLevelId !== state.currentLevelId) {
      actions.push({ at: now, from: state.currentLevelId, to: decision.nextLevelId, scene: decision.snapshot?.scene, predictedQoe: decision.snapshot?.predictedQoe });
      state.currentLevelId = decision.nextLevelId;
      state.lastActionAt = now;
    }
  }

  return { actions, finalLevel: state.currentLevelId, scenes };
}

function scorePolicy(profile, replayResult) {
  const downshifts = replayResult.actions.filter((action) => lowerLevel(action.to, action.from)).length;
  if (profile === "baseline" || profile === "delay-200") return downshifts === 0 ? 2 : -2 * downshifts;
  if (profile === "loss-5" || profile === "mixed") return downshifts > 0 ? 2 : -2;
  return 0;
}

function markdown(rows) {
  const lines = [
    "# AI-QoE Replay Comparison",
    "",
    `- Source: \`${path.relative(rootDir, sourceDir)}\``,
    "- Meaning: replay real clumsy stats to compare whether Rule-QoE and AI-QoE make useful or unnecessary downshift decisions.",
    "",
    "| Profile | Rule actions | Rule final | AI actions | AI final | AI scenes | Rule score | AI score |",
    "|---|---:|---|---:|---|---|---:|---:|"
  ];
  for (const row of rows) {
    lines.push(`| ${row.profile} | ${row.ruleActions} | ${row.ruleFinal} | ${row.aiActions} | ${row.aiFinal} | ${row.aiScenes} | ${row.ruleScore} | ${row.aiScore} |`);
  }
  const ruleTotal = rows.reduce((sum, row) => sum + row.ruleScore, 0);
  const aiTotal = rows.reduce((sum, row) => sum + row.aiScore, 0);
  lines.push("", `- Rule-QoE decision score: ${ruleTotal}`, `- AI-QoE decision score: ${aiTotal}`, `- Improvement: ${aiTotal - ruleTotal}`);
  return lines.join("\n") + "\n";
}

async function main() {
  await mkdir(runDir, { recursive: true });
  const rows = [];

  for (const profile of profiles) {
    const csv = await readFile(path.join(sourceDir, defaultStats[profile]), "utf8");
    const samples = parseCsv(csv).map(sampleFromRow);
    const rule = replay(samples, "rule");
    const ai = replay(samples, "ai");
    rows.push({
      profile,
      ruleActions: rule.actions.length,
      ruleFinal: rule.finalLevel,
      aiActions: ai.actions.length,
      aiFinal: ai.finalLevel,
      aiScenes: Object.entries(ai.scenes)
        .sort((a, b) => b[1] - a[1])
        .map(([scene, count]) => `${scene}:${count}`)
        .join(" "),
      ruleScore: scorePolicy(profile, rule),
      aiScore: scorePolicy(profile, ai),
      rule,
      ai
    });
  }

  const serializable = rows.map(({ rule, ai, ...row }) => ({ ...row, ruleActionsDetail: rule.actions, aiActionsDetail: ai.actions }));
  await writeFile(path.join(runDir, "replay-summary.json"), JSON.stringify(serializable, null, 2), "utf8");
  await writeFile(path.join(runDir, "summary.md"), markdown(rows), "utf8");
  console.log(`AI replay outputs written to: ${runDir}`);
  console.log(JSON.stringify(serializable, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
