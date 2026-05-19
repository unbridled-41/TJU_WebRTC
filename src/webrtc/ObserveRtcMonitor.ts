import { ClientMonitor } from "@observertc/client-monitor-js";
import type {
  ClientIssue,
  CongestionEventPayload,
  SampleCreatedEventPayload,
  ScoreEventPayload,
  StatsCollectedEventPayload
} from "@observertc/client-monitor-js";
import type { PeerRole } from "../types";

export type ObserveRtcStatus = "off" | "running" | "unsupported" | "closed" | "error";

export type ObserveRtcSummary = {
  status: ObserveRtcStatus;
  sampleCount: number;
  issueCount: number;
  eventCount: number;
  lastSampleAt?: number;
  lastScore?: number;
  lastIssue?: string;
  lastEvent?: string;
  statsCollectionMs?: number;
  peerConnections?: number;
  tracks?: number;
  sendingBitrate?: number;
  receivingBitrate?: number;
  avgRttMs?: number;
};

type ObserveRtcMonitorOptions = {
  peerId: string;
  roomId: string;
  sessionId: number;
  role: Exclude<PeerRole, "unknown">;
  onSummary: (summary: ObserveRtcSummary) => void;
  onEvent: (message: string) => void;
};

const noopLogger = {
  trace: (..._args: unknown[]) => undefined,
  debug: (..._args: unknown[]) => undefined,
  info: (..._args: unknown[]) => undefined,
  warn: (..._args: unknown[]) => undefined,
  error: (..._args: unknown[]) => undefined
};

export function createObserveRtcSummary(status: ObserveRtcStatus = "off", lastEvent?: string): ObserveRtcSummary {
  return {
    status,
    sampleCount: 0,
    issueCount: 0,
    eventCount: 0,
    lastEvent
  };
}

export class ObserveRtcMonitor {
  private readonly monitor: ClientMonitor;
  private summary: ObserveRtcSummary = createObserveRtcSummary("running", "ObserveRTC 初始化中");

  constructor(private readonly options: ObserveRtcMonitorOptions) {
    this.monitor = new ClientMonitor({
      clientId: options.peerId,
      callId: `${options.roomId}-${options.sessionId}`,
      collectingPeriodInMs: 1000,
      samplingPeriodInMs: 3000,
      bufferingEventsForSamples: true,
      integrateNavigatorMediaDevices: false,
      appData: {
        roomId: options.roomId,
        sessionId: options.sessionId,
        role: options.role
      },
      logger: noopLogger
    });
    this.bindEvents();
  }

  start(peerConnection: RTCPeerConnection) {
    this.monitor.addSource(peerConnection, "RTCPeerConnection");
    this.patchSummary({
      status: "running",
      lastEvent: "ObserveRTC 已接入 P2P RTCPeerConnection"
    });
    this.options.onEvent("ObserveRTC 已接入 P2P RTCPeerConnection");
  }

  close() {
    this.monitor.close();
    this.patchSummary({
      status: "closed",
      lastEvent: "ObserveRTC 监控已关闭"
    });
  }

  private bindEvents() {
    this.monitor.on("stats-collected", (payload) => this.handleStatsCollected(payload));
    this.monitor.on("sample-created", (payload) => this.handleSampleCreated(payload));
    this.monitor.on("issue", (issue) => this.handleIssue(issue));
    this.monitor.on("congestion", (payload) => this.handleCongestion(payload));
    this.monitor.on("score", (payload) => this.handleScore(payload));
    this.monitor.on("cpulimitation", () => this.handleDetectorEvent("ObserveRTC 检测到 CPU 编码压力"));
    this.monitor.on("freezed-video-track", () => this.handleDetectorEvent("ObserveRTC 检测到视频冻结"));
    this.monitor.on("dry-inbound-track", () => this.handleDetectorEvent("ObserveRTC 检测到接收轨道停滞"));
    this.monitor.on("dry-outbound-track", () => this.handleDetectorEvent("ObserveRTC 检测到发送轨道停滞"));
    this.monitor.on("too-long-pc-connection-establishment", () => this.handleDetectorEvent("ObserveRTC 检测到建连耗时过长"));
  }

  private handleStatsCollected(payload: StatsCollectedEventPayload) {
    const monitor = payload.clientMonitor;
    this.patchSummary({
      statsCollectionMs: payload.durationOfCollectingStatsInMs,
      peerConnections: monitor.peerConnections.length,
      tracks: monitor.tracks.length,
      sendingBitrate: positiveOrUndefined(monitor.sendingAudioBitrate + monitor.sendingVideoBitrate),
      receivingBitrate: positiveOrUndefined(monitor.receivingAudioBitrate + monitor.receivingVideoBitrate),
      avgRttMs: positiveOrUndefined(monitor.avgRttInSec * 1000)
    });
  }

  private handleSampleCreated(payload: SampleCreatedEventPayload) {
    const sample = payload.sample;
    const sampleIssues = sample.clientIssues?.length ?? 0;
    const peerConnections = sample.peerConnections?.length ?? this.summary.peerConnections;
    const lastScore = toHundredPointScore(sample.score ?? payload.clientMonitor.score);
    const message = `ObserveRTC sample #${this.summary.sampleCount + 1}：score=${formatNumber(lastScore)} pc=${peerConnections ?? 0} issues=${sampleIssues}`;
    this.patchSummary({
      sampleCount: this.summary.sampleCount + 1,
      eventCount: this.summary.eventCount + 1,
      lastSampleAt: sample.timestamp,
      lastScore,
      peerConnections,
      lastEvent: message
    });
    this.options.onEvent(message);
  }

  private handleIssue(issue: ClientIssue) {
    const message = `ObserveRTC issue：${issue.type}${issue.payload ? ` ${safePayload(issue.payload)}` : ""}`;
    this.patchSummary({
      issueCount: this.summary.issueCount + 1,
      eventCount: this.summary.eventCount + 1,
      lastIssue: message,
      lastEvent: message
    });
    this.options.onEvent(message);
  }

  private handleCongestion(payload: CongestionEventPayload) {
    const message = `ObserveRTC 拥塞：out=${formatBitrate(payload.availableOutgoingBitrate)} in=${formatBitrate(payload.availableIncomingBitrate)}`;
    this.patchSummary({
      eventCount: this.summary.eventCount + 1,
      lastEvent: message
    });
    this.options.onEvent(message);
  }

  private handleScore(payload: ScoreEventPayload) {
    this.patchSummary({
      lastScore: toHundredPointScore(payload.clientScore)
    });
  }

  private handleDetectorEvent(message: string) {
    this.patchSummary({
      eventCount: this.summary.eventCount + 1,
      lastEvent: message
    });
    this.options.onEvent(message);
  }

  private patchSummary(update: Partial<ObserveRtcSummary>) {
    this.summary = {
      ...this.summary,
      ...update
    };
    this.options.onSummary(this.summary);
  }
}

function positiveOrUndefined(value: number) {
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function toHundredPointScore(score?: number) {
  if (typeof score !== "number" || !Number.isFinite(score)) return undefined;
  return score <= 5 ? score * 20 : score;
}

function formatNumber(value?: number) {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(1) : "--";
}

function formatBitrate(value?: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "--";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)} Mbps`;
  return `${(value / 1_000).toFixed(0)} kbps`;
}

function safePayload(payload: ClientIssue["payload"]) {
  if (typeof payload === "string" || typeof payload === "number" || typeof payload === "boolean") {
    return String(payload);
  }
  try {
    return JSON.stringify(payload);
  } catch {
    return "";
  }
}
