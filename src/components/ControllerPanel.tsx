import { SlidersHorizontal } from "lucide-react";
import type { ControlAction, ControlStrategy, PeerRole, QualityLevelId, WeakProfile } from "../types";
import { getQualityLevel, QUALITY_LEVELS } from "../webrtc/AdaptiveController";

type Props = {
  role: PeerRole;
  strategy: ControlStrategy;
  weakProfile: WeakProfile;
  levelId: QualityLevelId;
  lastAction?: ControlAction;
  actionCount: number;
};

const strategyLabels: Record<ControlStrategy, string> = {
  default: "Default",
  "fixed-l3": "Fixed L3",
  "rule-qoe": "Rule-QoE",
  "ai-qoe": "AI-QoE"
};

const weakProfileLabels: Record<WeakProfile, string> = {
  off: "关闭",
  "mild-delay": "轻度延迟",
  "random-loss": "随机丢包",
  "bandwidth-drop": "带宽下降",
  mixed: "混合弱网"
};

function controllerHint(role: PeerRole, strategy: ControlStrategy) {
  if (role === "unknown") return "尚未启动连接";
  if (strategy === "default") return "Default 模式由浏览器拥塞控制自动处理";
  if (role !== "sender") return "接收端只负责观测，档位调整在发送端执行";
  return "暂无控制动作";
}

export function ControllerPanel({ role, strategy, weakProfile, levelId, lastAction, actionCount }: Props) {
  const controllerActive = role === "sender" && strategy !== "default";
  const level = controllerActive ? getQualityLevel(levelId) : undefined;

  return (
    <section className="controller-panel">
      <div className="panel-heading">
        <SlidersHorizontal size={18} />
        <span>自适应控制器</span>
      </div>
      <div className="controller-grid">
        <div>
          <span>策略</span>
          <strong>{strategyLabels[strategy]}</strong>
        </div>
        <div>
          <span>指标模拟</span>
          <strong>{weakProfileLabels[weakProfile]}</strong>
        </div>
        <div>
          <span>发送端档位</span>
          <strong>{level ? `${level.id} · ${level.label}` : strategy === "default" ? "浏览器自动" : "等待发送端"}</strong>
        </div>
        <div>
          <span>动作次数</span>
          <strong>{actionCount}</strong>
        </div>
      </div>
      <div className={`quality-levels${controllerActive ? "" : " inactive"}`}>
        {QUALITY_LEVELS.map((item) => (
          <span key={item.id} className={level && item.id === levelId ? "active" : ""}>
            {item.id}
          </span>
        ))}
      </div>
      <div className="last-action">
        {controllerActive && lastAction ? (
          <>
            <strong>
              {lastAction.from_level} → {lastAction.to_level}
            </strong>
            <span>{lastAction.reason}</span>
          </>
        ) : (
          <span>{controllerHint(role, strategy)}</span>
        )}
      </div>
    </section>
  );
}
