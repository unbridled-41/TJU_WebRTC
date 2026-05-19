import { Activity, Radar } from "lucide-react";
import type { ObservabilityMode, TransportMode } from "../types";
import type { ObserveRtcSummary } from "../webrtc/ObserveRtcMonitor";

type Props = {
  mode: ObservabilityMode;
  transportMode: TransportMode;
  summary: ObserveRtcSummary;
};

const modeLabels: Record<ObservabilityMode, string> = {
  basic: "基础 getStats",
  observertc: "ObserveRTC"
};

const statusLabels: Record<ObserveRtcSummary["status"], string> = {
  off: "未启用",
  running: "运行中",
  unsupported: "当前模式暂未接入",
  closed: "已关闭",
  error: "异常"
};

export function ObserveRtcPanel({ mode, transportMode, summary }: Props) {
  const supportText =
    mode === "observertc" && transportMode === "livekit"
      ? "LiveKit 模式保留 SDK getStats，ObserveRTC 当前接入 P2P PeerConnection。"
      : summary.lastEvent ?? "等待启动连接";

  return (
    <section className="observability-panel">
      <div className="panel-heading">
        <Radar size={18} />
        <span>监控增强</span>
      </div>
      <div className="observability-grid">
        <Metric label="模式" value={modeLabels[mode]} />
        <Metric label="状态" value={statusLabels[summary.status]} />
        <Metric label="ObserveRTC 样本" value={String(summary.sampleCount)} />
        <Metric label="Issue" value={String(summary.issueCount)} />
        <Metric label="ObserveRTC 评分" value={formatScore(summary.lastScore)} />
        <Metric label="采集耗时" value={formatMs(summary.statsCollectionMs)} />
        <Metric label="发送速率" value={formatBitrate(summary.sendingBitrate)} />
        <Metric label="接收速率" value={formatBitrate(summary.receivingBitrate)} />
        <Metric label="平均 RTT" value={formatMs(summary.avgRttMs)} />
        <Metric label="PC / Track" value={`${summary.peerConnections ?? 0} / ${summary.tracks ?? 0}`} />
      </div>
      <div className="observability-event">
        <Activity size={16} />
        <span>{supportText}</span>
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function formatScore(value?: number) {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(1) : "--";
}

function formatMs(value?: number) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(0)} ms` : "--";
}

function formatBitrate(value?: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "--";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)} Mbps`;
  return `${(value / 1_000).toFixed(0)} kbps`;
}
