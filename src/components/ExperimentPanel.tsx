import { BarChart3, Download, FileText, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { compareSessions, getSummary, listSessions, reportMarkdownUrl, statsCsvUrl } from "../api/client";
import type { ControlAction, MetricSample, Session, SessionSummary } from "../types";

type Props = {
  sessionId?: number;
  samples: MetricSample[];
  actions: ControlAction[];
};

function fmt(value?: number | null, digits = 2, suffix = "") {
  if (value === undefined || value === null || Number.isNaN(value)) return "--";
  return `${value.toFixed(digits)}${suffix}`;
}

function percent(value?: number | null) {
  if (value === undefined || value === null) return "--";
  return `${(value * 100).toFixed(1)}%`;
}

function mbps(value?: number | null) {
  if (value === undefined || value === null) return "--";
  return `${(value / 1_000_000).toFixed(2)} Mbps`;
}

export function ExperimentPanel({ sessionId, samples, actions }: Props) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [comparison, setComparison] = useState<SessionSummary[]>([]);
  const [currentSummary, setCurrentSummary] = useState<SessionSummary | undefined>();
  const [error, setError] = useState<string | undefined>();

  const localSummary = useMemo(() => {
    const qoes = samples.map((item) => item.qoe_score).filter((item): item is number => typeof item === "number");
    const poorCount = qoes.filter((item) => item < 50).length;
    return {
      sampleCount: samples.length,
      actionCount: actions.length,
      latestQoe: qoes.at(-1),
      minQoe: qoes.length ? Math.min(...qoes) : undefined,
      poorRatio: qoes.length ? poorCount / qoes.length : undefined
    };
  }, [actions.length, samples]);

  const refresh = useCallback(async () => {
    try {
      setError(undefined);
      const nextSessions = await listSessions(30);
      setSessions(nextSessions);
      if (sessionId) {
        setCurrentSummary(await getSummary(sessionId));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [sessionId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const toggle = (id: number) => {
    setSelected((items) => {
      if (items.includes(id)) return items.filter((item) => item !== id);
      return [...items, id].slice(-4);
    });
  };

  const runComparison = async () => {
    if (selected.length === 0) return;
    try {
      setError(undefined);
      const result = await compareSessions(selected);
      setComparison(result.sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className="experiment-panel">
      <div className="panel-heading">
        <BarChart3 size={18} />
        <span>实验数据采集与对比</span>
      </div>

      <div className="experiment-actions">
        <button className="secondary" type="button" onClick={() => void refresh()}>
          <RefreshCw size={16} />
          刷新实验
        </button>
        <button type="button" onClick={() => void runComparison()} disabled={selected.length === 0}>
          <BarChart3 size={16} />
          对比选中
        </button>
        {sessionId ? (
          <>
            <a className="link-button" href={statsCsvUrl(sessionId)} target="_blank" rel="noreferrer">
              <Download size={16} />
              导出 CSV
            </a>
            <a className="link-button" href={reportMarkdownUrl(sessionId)} target="_blank" rel="noreferrer">
              <FileText size={16} />
              导出报告
            </a>
          </>
        ) : null}
      </div>

      {error ? <div className="inline-error">{error}</div> : null}

      <div className="summary-strip">
        <div>
          <span>当前 Session</span>
          <strong>{sessionId ?? "--"}</strong>
        </div>
        <div>
          <span>本地样本</span>
          <strong>{localSummary.sampleCount}</strong>
        </div>
        <div>
          <span>控制动作</span>
          <strong>{localSummary.actionCount}</strong>
        </div>
        <div>
          <span>最新 QoE</span>
          <strong>{fmt(localSummary.latestQoe, 0)}</strong>
        </div>
        <div>
          <span>最低 QoE</span>
          <strong>{fmt(currentSummary?.min_qoe ?? localSummary.minQoe, 0)}</strong>
        </div>
        <div>
          <span>低质量占比</span>
          <strong>{percent(currentSummary?.poor_time_ratio ?? localSummary.poorRatio)}</strong>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>选择</th>
              <th>ID</th>
              <th>标签</th>
              <th>策略</th>
              <th>弱网</th>
              <th>开始时间</th>
              <th>导出</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => (
              <tr key={session.id}>
                <td>
                  <input type="checkbox" checked={selected.includes(session.id)} onChange={() => toggle(session.id)} />
                </td>
                <td>{session.id}</td>
                <td>{session.label || ""}</td>
                <td>{session.strategy}</td>
                <td>{session.weak_profile}</td>
                <td>{session.started_at}</td>
                <td>
                  <a href={statsCsvUrl(session.id)} target="_blank" rel="noreferrer">
                    CSV
                  </a>
                  <span> / </span>
                  <a href={reportMarkdownUrl(session.id)} target="_blank" rel="noreferrer">
                    MD
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {comparison.length ? (
        <div className="table-wrap comparison-table">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>策略</th>
                <th>弱网</th>
                <th>样本</th>
                <th>动作</th>
                <th>Avg QoE</th>
                <th>Min QoE</th>
                <th>低质量占比</th>
                <th>Avg RTT</th>
                <th>Avg Loss</th>
                <th>Avg Bitrate</th>
              </tr>
            </thead>
            <tbody>
              {comparison.map((item) => (
                <tr key={item.session_id}>
                  <td>{item.session_id}</td>
                  <td>{item.strategy}</td>
                  <td>{item.weak_profile}</td>
                  <td>{item.sample_count}</td>
                  <td>{item.action_count}</td>
                  <td>{fmt(item.avg_qoe, 1)}</td>
                  <td>{fmt(item.min_qoe, 1)}</td>
                  <td>{percent(item.poor_time_ratio)}</td>
                  <td>{fmt(item.avg_rtt_ms, 0, " ms")}</td>
                  <td>{percent(item.avg_packet_loss_rate)}</td>
                  <td>{mbps(item.avg_receiving_bitrate ?? item.avg_sending_bitrate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

