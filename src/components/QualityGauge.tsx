import { Activity } from "lucide-react";
import { qualityLabel } from "../webrtc/qoe";

type Props = {
  qoe?: number;
};

export function QualityGauge({ qoe }: Props) {
  const value = Math.round(qoe ?? 0);
  const label = qualityLabel(qoe);
  const tone = value >= 85 ? "excellent" : value >= 70 ? "good" : value >= 50 ? "fair" : value >= 30 ? "poor" : "bad";

  return (
    <section className={`quality-gauge ${tone}`}>
      <div className="panel-heading">
        <Activity size={18} />
        <span>QoE Score</span>
      </div>
      <div className="gauge-value">{qoe === undefined ? "--" : value}</div>
      <div className="gauge-label">{label}</div>
      <div className="gauge-bar">
        <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </section>
  );
}

