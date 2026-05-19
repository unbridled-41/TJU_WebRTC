import type { ControlAction, ControlStrategy, MetricSample, QualityLevel, QualityLevelId } from "../types";

export const QUALITY_LEVELS: QualityLevel[] = [
  { id: "L0", label: "180p / 180 kbps", width: 320, height: 180, maxBitrate: 180_000, maxFramerate: 10, scaleResolutionDownBy: 4 },
  { id: "L1", label: "240p / 300 kbps", width: 426, height: 240, maxBitrate: 300_000, maxFramerate: 15, scaleResolutionDownBy: 3 },
  { id: "L2", label: "360p / 600 kbps", width: 640, height: 360, maxBitrate: 600_000, maxFramerate: 20, scaleResolutionDownBy: 2 },
  { id: "L3", label: "480p / 1000 kbps", width: 854, height: 480, maxBitrate: 1_000_000, maxFramerate: 24, scaleResolutionDownBy: 1.5 },
  { id: "L4", label: "720p / 1800 kbps", width: 1280, height: 720, maxBitrate: 1_800_000, maxFramerate: 30, scaleResolutionDownBy: 1 }
];

export type RuleState = {
  currentLevelId: QualityLevelId;
  lastActionAt: number;
  goodSince?: number;
};

export type RuleDecision = {
  nextLevelId?: QualityLevelId;
  reason?: string;
  goodSince?: number;
};

export type AiNetworkScene = "normal" | "delay" | "loss" | "bandwidth" | "mixed";

export type AiQoeSnapshot = {
  scene: AiNetworkScene;
  confidence: number;
  qoeAvg: number;
  predictedQoe: number;
  rttAvg: number;
  jitterAvg: number;
  lossAvg: number;
  fpsAvg: number;
  bitrateAvg: number;
};

export type AiDecision = RuleDecision & {
  scene: AiNetworkScene;
  confidence: number;
  predictedQoe: number;
  history: MetricSample[];
};

const AI_WINDOW_SIZE = 8;

const AI_SCENE_PROFILES: Record<AiNetworkScene, Omit<AiQoeSnapshot, "scene" | "confidence" | "predictedQoe">> = {
  normal: { qoeAvg: 68, rttAvg: 5, jitterAvg: 5, lossAvg: 0, fpsAvg: 1.2, bitrateAvg: 20_000 },
  delay: { qoeAvg: 48, rttAvg: 430, jitterAvg: 15, lossAvg: 0, fpsAvg: 1.1, bitrateAvg: 20_000 },
  loss: { qoeAvg: 66, rttAvg: 3, jitterAvg: 6, lossAvg: 0.05, fpsAvg: 2.5, bitrateAvg: 150_000 },
  bandwidth: { qoeAvg: 52, rttAvg: 80, jitterAvg: 45, lossAvg: 0.01, fpsAvg: 12, bitrateAvg: 45_000 },
  mixed: { qoeAvg: 30, rttAvg: 535, jitterAvg: 145, lossAvg: 0.06, fpsAvg: 1.1, bitrateAvg: 180_000 }
};

export function getQualityLevel(id: QualityLevelId): QualityLevel {
  const level = QUALITY_LEVELS.find((item) => item.id === id);
  if (!level) throw new Error(`Unknown quality level: ${id}`);
  return level;
}

export function stepQualityLevel(currentLevelId: QualityLevelId, delta: number): QualityLevelId {
  const currentIndex = QUALITY_LEVELS.findIndex((item) => item.id === currentLevelId);
  const nextIndex = Math.max(0, Math.min(QUALITY_LEVELS.length - 1, currentIndex + delta));
  return QUALITY_LEVELS[nextIndex].id;
}

function metric(sample: MetricSample, key: keyof MetricSample, fallback = 0) {
  const value = sample[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function levelIndex(levelId: QualityLevelId) {
  return QUALITY_LEVELS.findIndex((item) => item.id === levelId);
}

function lowerLevel(targetLevelId: QualityLevelId, currentLevelId: QualityLevelId) {
  return levelIndex(targetLevelId) < levelIndex(currentLevelId);
}

function higherLevel(targetLevelId: QualityLevelId, currentLevelId: QualityLevelId) {
  return levelIndex(targetLevelId) > levelIndex(currentLevelId);
}

function clamp(value: number, minimum = 0, maximum = 100) {
  return Math.max(minimum, Math.min(maximum, value));
}

function average(values: number[], fallback: number) {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return fallback;
  return finite.reduce((sum, value) => sum + value, 0) / finite.length;
}

function featureValues(samples: MetricSample[], key: keyof MetricSample, fallback: number) {
  const values = samples
    .map((sample) => sample[key])
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return values.length > 0 ? values : [fallback];
}

function trend(values: number[]) {
  if (values.length < 2) return 0;
  const split = Math.max(1, Math.floor(values.length / 2));
  const head = average(values.slice(0, split), values[0] ?? 0);
  const tail = average(values.slice(split), values.at(-1) ?? head);
  return tail - head;
}

function distanceToProfile(snapshot: Omit<AiQoeSnapshot, "scene" | "confidence" | "predictedQoe">, scene: AiNetworkScene) {
  const profile = AI_SCENE_PROFILES[scene];
  const parts = [
    ((snapshot.rttAvg - profile.rttAvg) / 600) ** 2 * 3.5,
    ((snapshot.jitterAvg - profile.jitterAvg) / 200) ** 2 * 2.5,
    ((snapshot.lossAvg - profile.lossAvg) / 0.12) ** 2 * 3,
    ((snapshot.qoeAvg - profile.qoeAvg) / 100) ** 2 * 1.5,
    ((snapshot.fpsAvg - profile.fpsAvg) / 30) ** 2 * 0.5,
    ((snapshot.bitrateAvg - profile.bitrateAvg) / 300_000) ** 2 * 0.4
  ];
  return parts.reduce((sum, value) => sum + value, 0);
}

function classifyAiScene(snapshot: Omit<AiQoeSnapshot, "scene" | "confidence" | "predictedQoe">) {
  if (snapshot.rttAvg > 250 && snapshot.lossAvg < 0.015 && snapshot.jitterAvg < 70) {
    return { scene: "delay" as const, confidence: 0.92 };
  }
  if (snapshot.rttAvg > 250 && (snapshot.lossAvg >= 0.015 || snapshot.jitterAvg >= 70)) {
    return { scene: "mixed" as const, confidence: 0.9 };
  }
  if (snapshot.lossAvg > 0.02 && snapshot.rttAvg < 150) {
    return { scene: "loss" as const, confidence: 0.88 };
  }

  const ranked = (Object.keys(AI_SCENE_PROFILES) as AiNetworkScene[])
    .map((scene) => ({ scene, distance: distanceToProfile(snapshot, scene) }))
    .sort((a, b) => a.distance - b.distance);
  const best = ranked[0];
  const second = ranked[1];
  const gap = second ? second.distance - best.distance : 1;
  return {
    scene: best.scene,
    confidence: clamp(0.55 + gap, 0.55, 0.95)
  };
}

export function buildAiQoeSnapshot(samples: MetricSample[]): AiQoeSnapshot {
  const recent = samples.slice(-AI_WINDOW_SIZE);
  const qoeValues = featureValues(recent, "qoe_score", 100);
  const rttValues = featureValues(recent, "rtt_ms", 0);
  const jitterValues = featureValues(recent, "jitter_ms", 0);
  const lossValues = featureValues(recent, "packet_loss_rate", 0);
  const fpsValues = featureValues(recent, "fps", 30);
  const bitrateValues = recent
    .map((sample) => {
      const receiving = sample.receiving_bitrate;
      const sending = sample.sending_bitrate;
      return typeof receiving === "number" && Number.isFinite(receiving)
        ? receiving
        : typeof sending === "number" && Number.isFinite(sending)
          ? sending
          : undefined;
    })
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  const base = {
    qoeAvg: average(qoeValues, 100),
    rttAvg: average(rttValues, 0),
    jitterAvg: average(jitterValues, 0),
    lossAvg: average(lossValues, 0),
    fpsAvg: average(fpsValues, 30),
    bitrateAvg: average(bitrateValues, 0)
  };
  const qoeTrend = trend(qoeValues);
  const rttTrend = Math.max(0, trend(rttValues));
  const jitterTrend = Math.max(0, trend(jitterValues));
  const lossTrend = Math.max(0, trend(lossValues));
  const predictionPenalty = rttTrend / 25 + jitterTrend / 12 + lossTrend * 250;
  const predictedQoe = clamp(base.qoeAvg + qoeTrend * 1.2 - predictionPenalty);
  const classification = classifyAiScene(base);

  return {
    ...base,
    ...classification,
    predictedQoe
  };
}

export function decideRuleAction(sample: MetricSample, state: RuleState, now = Date.now()): RuleDecision {
  const qoe = metric(sample, "qoe_score", 100);
  const loss = metric(sample, "packet_loss_rate", 0);
  const rtt = metric(sample, "rtt_ms", 0);
  const jitter = metric(sample, "jitter_ms", 0);
  const fps = metric(sample, "fps", 30);
  const elapsed = now - state.lastActionAt;

  if ((qoe < 50 || loss > 0.05 || rtt > 350) && elapsed >= 6000) {
    return {
      nextLevelId: stepQualityLevel(state.currentLevelId, -2),
      goodSince: undefined,
      reason: `严重弱网：QoE=${qoe.toFixed(1)} loss=${(loss * 100).toFixed(1)}% rtt=${rtt.toFixed(0)}ms`
    };
  }

  if ((qoe < 70 || loss > 0.02 || rtt > 220 || jitter > 80 || fps < 18) && elapsed >= 4000) {
    return {
      nextLevelId: stepQualityLevel(state.currentLevelId, -1),
      goodSince: undefined,
      reason: `质量下降：QoE=${qoe.toFixed(1)} loss=${(loss * 100).toFixed(1)}% rtt=${rtt.toFixed(0)}ms jitter=${jitter.toFixed(0)}ms`
    };
  }

  const isGood = qoe > 85 && loss < 0.01 && (rtt === 0 || rtt < 150) && jitter < 35 && fps >= 22;
  const goodSince = isGood ? state.goodSince ?? now : undefined;

  if (isGood && goodSince !== undefined && now - goodSince >= 10_000 && elapsed >= 8000) {
    return {
      nextLevelId: stepQualityLevel(state.currentLevelId, 1),
      goodSince: now,
      reason: `网络稳定：QoE=${qoe.toFixed(1)} loss=${(loss * 100).toFixed(1)}%`
    };
  }

  return { goodSince };
}

export function decideAiAction(sample: MetricSample, state: RuleState, history: MetricSample[], now = Date.now()): AiDecision {
  const nextHistory = [...history, sample].slice(-AI_WINDOW_SIZE);
  const snapshot = buildAiQoeSnapshot(nextHistory);
  const elapsed = now - state.lastActionAt;
  let nextLevelId: QualityLevelId | undefined;
  let reason: string | undefined;
  let goodSince: number | undefined;

  if (nextHistory.length < 5) {
    return {
      goodSince: state.goodSince,
      history: nextHistory,
      scene: snapshot.scene,
      confidence: snapshot.confidence,
      predictedQoe: snapshot.predictedQoe
    };
  }

  if (snapshot.scene === "normal") {
    const isGood =
      snapshot.predictedQoe > 85 &&
      snapshot.lossAvg < 0.01 &&
      snapshot.rttAvg < 150 &&
      snapshot.jitterAvg < 35 &&
      snapshot.fpsAvg >= 22;
    goodSince = isGood ? state.goodSince ?? now : undefined;
    if (isGood && goodSince !== undefined && now - goodSince >= 12_000 && elapsed >= 10_000) {
      nextLevelId = stepQualityLevel(state.currentLevelId, 1);
      reason = `AI-QoE 识别正常网络，预测 QoE=${snapshot.predictedQoe.toFixed(1)}，尝试升档`;
      goodSince = now;
    }
  }

  if (snapshot.scene === "delay") {
    goodSince = state.goodSince;
    if (higherLevel("L3", state.currentLevelId) && elapsed >= 8_000 && snapshot.lossAvg < 0.01) {
      nextLevelId = stepQualityLevel(state.currentLevelId, 1);
      reason = `AI-QoE 识别纯延迟，预测 QoE=${snapshot.predictedQoe.toFixed(1)}，恢复到中档而非继续降码率`;
    }
  }

  if (snapshot.scene === "loss" && elapsed >= 4_000) {
    const target = snapshot.lossAvg > 0.07 || snapshot.predictedQoe < 45 ? "L1" : "L2";
    if (lowerLevel(target, state.currentLevelId)) {
      nextLevelId = target;
      reason = `AI-QoE 识别丢包场景，loss=${(snapshot.lossAvg * 100).toFixed(1)}%，预测 QoE=${snapshot.predictedQoe.toFixed(1)}`;
    }
  }

  if (snapshot.scene === "mixed" && elapsed >= 4_000) {
    const target = snapshot.predictedQoe < 25 || snapshot.lossAvg > 0.12 ? "L0" : snapshot.predictedQoe < 45 || snapshot.jitterAvg > 100 || snapshot.lossAvg > 0.04 ? "L1" : "L2";
    if (lowerLevel(target, state.currentLevelId)) {
      nextLevelId = target;
      reason = `AI-QoE 识别混合弱网，rtt=${snapshot.rttAvg.toFixed(0)}ms jitter=${snapshot.jitterAvg.toFixed(0)}ms，预测 QoE=${snapshot.predictedQoe.toFixed(1)}`;
    }
  }

  if (snapshot.scene === "bandwidth" && elapsed >= 4_000) {
    const target = snapshot.predictedQoe < 45 || snapshot.fpsAvg < 12 ? "L1" : "L2";
    if (lowerLevel(target, state.currentLevelId)) {
      nextLevelId = target;
      reason = `AI-QoE 识别带宽受限，bitrate=${(snapshot.bitrateAvg / 1000).toFixed(0)}kbps，预测 QoE=${snapshot.predictedQoe.toFixed(1)}`;
    }
  }

  return {
    nextLevelId,
    reason,
    goodSince,
    history: nextHistory,
    scene: snapshot.scene,
    confidence: snapshot.confidence,
    predictedQoe: snapshot.predictedQoe
  };
}

export async function applyQualityLevel(sender: RTCRtpSender, level: QualityLevel): Promise<void> {
  const params = sender.getParameters();
  params.encodings = params.encodings?.length ? params.encodings : [{}];
  params.encodings[0] = {
    ...params.encodings[0],
    maxBitrate: level.maxBitrate,
    maxFramerate: level.maxFramerate,
    scaleResolutionDownBy: level.scaleResolutionDownBy
  };
  await sender.setParameters(params);
}

export class RuleBasedAdaptiveController {
  private state: RuleState;
  private aiHistory: MetricSample[] = [];

  constructor(
    private readonly sender: RTCRtpSender,
    private readonly peerId: string,
    initialLevelId: QualityLevelId = "L3"
  ) {
    this.state = {
      currentLevelId: initialLevelId,
      lastActionAt: 0,
      goodSince: undefined
    };
  }

  get currentLevelId() {
    return this.state.currentLevelId;
  }

  async applyInitial(strategy: ControlStrategy, reason = "初始化质量档位"): Promise<ControlAction> {
    return this.applyLevel(this.state.currentLevelId, strategy, reason, undefined);
  }

  async evaluate(sample: MetricSample): Promise<ControlAction | undefined> {
    const decision = decideRuleAction(sample, this.state);
    this.state.goodSince = decision.goodSince;
    if (!decision.nextLevelId || decision.nextLevelId === this.state.currentLevelId) return undefined;
    return this.applyLevel(decision.nextLevelId, "rule-qoe", decision.reason ?? "规则控制动作", sample);
  }

  async evaluateAi(sample: MetricSample): Promise<ControlAction | undefined> {
    const decision = decideAiAction(sample, this.state, this.aiHistory);
    this.aiHistory = decision.history;
    this.state.goodSince = decision.goodSince;
    if (!decision.nextLevelId || decision.nextLevelId === this.state.currentLevelId) return undefined;
    return this.applyLevel(
      decision.nextLevelId,
      "ai-qoe",
      decision.reason ?? `AI-QoE 场景=${decision.scene} 置信度=${decision.confidence.toFixed(2)}`,
      sample
    );
  }

  async forceLevel(levelId: QualityLevelId, strategy: ControlStrategy, reason: string): Promise<ControlAction> {
    return this.applyLevel(levelId, strategy, reason, undefined);
  }

  private async applyLevel(levelId: QualityLevelId, strategy: ControlStrategy, reason: string, sample?: MetricSample): Promise<ControlAction> {
    const fromLevel = this.state.currentLevelId;
    const level = getQualityLevel(levelId);
    await applyQualityLevel(this.sender, level);
    this.state.currentLevelId = levelId;
    this.state.lastActionAt = Date.now();
    return {
      peer_id: this.peerId,
      strategy,
      from_level: fromLevel,
      to_level: levelId,
      max_bitrate: level.maxBitrate,
      max_framerate: level.maxFramerate,
      scale_resolution_down_by: level.scaleResolutionDownBy,
      reason,
      qoe_score: sample?.qoe_score,
      rtt_ms: sample?.rtt_ms,
      packet_loss_rate: sample?.packet_loss_rate,
      timestamp: Date.now()
    };
  }
}
