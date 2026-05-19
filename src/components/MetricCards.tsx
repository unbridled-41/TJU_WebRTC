import { Gauge, Radio, Timer, Wifi } from "lucide-react";
import type { MetricSample } from "../types";

function fmt(value?: number, suffix = "") {
  if (value === undefined || Number.isNaN(value)) return "--";
  return `${value.toFixed(value >= 100 ? 0 : 2)}${suffix}`;
}

export function MetricCards({ sample }: { sample?: MetricSample }) {
  const bitrate = ((sample?.receiving_bitrate ?? sample?.sending_bitrate ?? 0) / 1_000_000) || undefined;

  return (
    <div className="metric-grid">
      <article className="metric-card">
        <Timer size={18} />
        <span>RTT</span>
        <strong>{fmt(sample?.rtt_ms, " ms")}</strong>
      </article>
      <article className="metric-card">
        <Wifi size={18} />
        <span>Jitter</span>
        <strong>{fmt(sample?.jitter_ms, " ms")}</strong>
      </article>
      <article className="metric-card">
        <Radio size={18} />
        <span>Loss</span>
        <strong>{fmt(sample?.packet_loss_rate === undefined ? undefined : sample.packet_loss_rate * 100, "%")}</strong>
      </article>
      <article className="metric-card">
        <Gauge size={18} />
        <span>Bitrate</span>
        <strong>{fmt(bitrate, " Mbps")}</strong>
      </article>
    </div>
  );
}

