import * as echarts from "echarts";
import { useEffect, useRef } from "react";
import type { MetricSample } from "../types";

type Props = {
  samples: MetricSample[];
};

function shortTime(ts: number) {
  return new Date(ts).toLocaleTimeString();
}

export function MetricChart({ samples }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: "canvas" });
    const times = samples.map((sample) => shortTime(sample.timestamp));
    chart.setOption({
      animation: false,
      tooltip: { trigger: "axis" },
      legend: {
        top: 0,
        textStyle: { color: "#475569" }
      },
      grid: { top: 42, left: 46, right: 22, bottom: 38 },
      xAxis: {
        type: "category",
        data: times,
        axisLabel: { color: "#64748b" }
      },
      yAxis: [
        {
          type: "value",
          name: "QoE / ms",
          min: 0,
          axisLabel: { color: "#64748b" },
          splitLine: { lineStyle: { color: "#e2e8f0" } }
        },
        {
          type: "value",
          name: "Mbps",
          min: 0,
          axisLabel: { color: "#64748b" },
          splitLine: { show: false }
        }
      ],
      series: [
        {
          name: "QoE",
          type: "line",
          smooth: true,
          data: samples.map((sample) => sample.qoe_score ?? null),
          color: "#059669",
          showSymbol: false
        },
        {
          name: "RTT",
          type: "line",
          smooth: true,
          data: samples.map((sample) => sample.rtt_ms ?? null),
          color: "#dc2626",
          showSymbol: false
        },
        {
          name: "Bitrate",
          type: "line",
          yAxisIndex: 1,
          smooth: true,
          data: samples.map((sample) => ((sample.receiving_bitrate ?? sample.sending_bitrate ?? 0) / 1_000_000).toFixed(2)),
          color: "#2563eb",
          showSymbol: false
        },
        {
          name: "Loss %",
          type: "line",
          smooth: true,
          data: samples.map((sample) => ((sample.packet_loss_rate ?? 0) * 100).toFixed(2)),
          color: "#f97316",
          showSymbol: false
        }
      ]
    });
    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [samples]);

  return <div className="metric-chart" ref={ref} />;
}

