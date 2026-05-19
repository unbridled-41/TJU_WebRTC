import { Cable, CircleStop, FlaskConical, Play, RefreshCw, Send, Video } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createLiveKitToken, createSession, postControlAction } from "../api/client";
import { ControllerPanel } from "../components/ControllerPanel";
import { EventLog } from "../components/EventLog";
import { ExperimentPanel } from "../components/ExperimentPanel";
import { MetricCards } from "../components/MetricCards";
import { MetricChart } from "../components/MetricChart";
import { ObserveRtcPanel } from "../components/ObserveRtcPanel";
import { QualityGauge } from "../components/QualityGauge";
import { VideoPanel } from "../components/VideoPanel";
import type {
  ControlAction,
  ControlStrategy,
  MetricSample,
  ObservabilityMode,
  PeerRole,
  QualityLevelId,
  SignalingMessage,
  SourceMode,
  TransportMode,
  WeakProfile
} from "../types";
import { RuleBasedAdaptiveController } from "../webrtc/AdaptiveController";
import { LiveKitRoomManager } from "../webrtc/LiveKitRoomManager";
import { MediaSourceManager } from "../webrtc/MediaSourceManager";
import { createObserveRtcSummary, ObserveRtcMonitor } from "../webrtc/ObserveRtcMonitor";
import { PeerConnectionManager } from "../webrtc/PeerConnectionManager";
import { SignalingClient } from "../webrtc/SignalingClient";
import { StatsCollector } from "../webrtc/StatsCollector";
import { applyWeakProfile } from "../webrtc/WeakProfiles";

const DEFAULT_ROOM = "lab-room";

function initialControlReason(strategy: ControlStrategy) {
  if (strategy === "fixed-l3") return "固定 L3 基线";
  if (strategy === "ai-qoe") return "AI-QoE 初始档位";
  return "Rule-QoE 初始档位";
}

function makePeerId() {
  return `peer-${Math.random().toString(36).slice(2, 8)}`;
}

function sessionStorageKey(roomId: string) {
  return `webrtc-qoe-session:${roomId}`;
}

function parseSessionId(value: string | null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function LabPage() {
  const [roomId, setRoomId] = useState(DEFAULT_ROOM);
  const [peerId] = useState(makePeerId);
  const [role, setRole] = useState<PeerRole>("unknown");
  const [sessionId, setSessionId] = useState<number | undefined>(() => {
    return parseSessionId(window.localStorage.getItem(sessionStorageKey(DEFAULT_ROOM)));
  });
  const [sourceMode, setSourceMode] = useState<SourceMode>("canvas");
  const [transportMode, setTransportMode] = useState<TransportMode>("p2p");
  const [strategy, setStrategy] = useState<ControlStrategy>("default");
  const [observabilityMode, setObservabilityMode] = useState<ObservabilityMode>("basic");
  const [weakProfile, setWeakProfile] = useState<WeakProfile>("off");
  const [currentLevel, setCurrentLevel] = useState<QualityLevelId>("L4");
  const [controlActions, setControlActions] = useState<ControlAction[]>([]);
  const [file, setFile] = useState<File | undefined>();
  const [localStream, setLocalStream] = useState<MediaStream | undefined>();
  const [remoteStream, setRemoteStream] = useState<MediaStream | undefined>();
  const [samples, setSamples] = useState<MetricSample[]>([]);
  const [events, setEvents] = useState<string[]>([]);
  const [connectionState, setConnectionState] = useState("idle");
  const [observeRtcSummary, setObserveRtcSummary] = useState(() => createObserveRtcSummary("off", "基础 getStats 指标采集"));

  const roleRef = useRef<PeerRole>("unknown");
  const managerRef = useRef<PeerConnectionManager | undefined>(undefined);
  const liveKitRef = useRef<LiveKitRoomManager | undefined>(undefined);
  const signalingRef = useRef<SignalingClient | undefined>(undefined);
  const statsRef = useRef<StatsCollector | undefined>(undefined);
  const observeRtcRef = useRef<ObserveRtcMonitor | undefined>(undefined);
  const controllerRef = useRef<RuleBasedAdaptiveController | undefined>(undefined);
  const evaluatingControllerRef = useRef(false);
  const mediaSourceRef = useRef(new MediaSourceManager());
  const localStreamReadyRef = useRef(false);
  const strategyRef = useRef<ControlStrategy>("default");
  const observabilityModeRef = useRef<ObservabilityMode>("basic");
  const weakProfileRef = useRef<WeakProfile>("off");
  const transportModeRef = useRef<TransportMode>("p2p");

  const latestSample = samples.at(-1);

  const appendEvent = useCallback((message: string) => {
    const time = new Date().toLocaleTimeString();
    setEvents((items) => [`${time}  ${message}`, ...items].slice(0, 80));
  }, []);

  useEffect(() => {
    strategyRef.current = strategy;
  }, [strategy]);

  useEffect(() => {
    observabilityModeRef.current = observabilityMode;
    setObserveRtcSummary(
      observabilityMode === "observertc"
        ? createObserveRtcSummary("off", "ObserveRTC 将在下一次 P2P 启动时接入")
        : createObserveRtcSummary("off", "基础 getStats 指标采集")
    );
  }, [observabilityMode]);

  useEffect(() => {
    transportModeRef.current = transportMode;
    appendEvent(`传输模式：${transportMode === "p2p" ? "P2P Lab" : "LiveKit SFU"}`);
  }, [appendEvent, transportMode]);

  useEffect(() => {
    weakProfileRef.current = weakProfile;
    appendEvent(`弱网指标模拟：${weakProfile}`);
  }, [appendEvent, weakProfile]);

  const ensureSession = useCallback(async () => {
    const savedSessionId = parseSessionId(window.localStorage.getItem(sessionStorageKey(roomId)));
    if (savedSessionId && savedSessionId !== sessionId) {
      setSessionId(savedSessionId);
      return savedSessionId;
    }
    if (sessionId) return sessionId;
    const created = await createSession(roomId, {
      label: `${transportModeRef.current} / ${strategyRef.current} / ${weakProfileRef.current} / ${new Date().toLocaleTimeString()}`,
      mode: transportModeRef.current,
      strategy: strategyRef.current,
      weakProfile: weakProfileRef.current
    });
    window.localStorage.setItem(sessionStorageKey(roomId), String(created.id));
    setSessionId(created.id);
    appendEvent(`创建实验会话 #${created.id}`);
    return created.id;
  }, [appendEvent, roomId, sessionId]);

  const resetSession = useCallback(async () => {
    const created = await createSession(roomId, {
      label: `${transportModeRef.current} / ${strategyRef.current} / ${weakProfileRef.current} / ${new Date().toLocaleTimeString()}`,
      mode: transportModeRef.current,
      strategy: strategyRef.current,
      weakProfile: weakProfileRef.current
    });
    window.localStorage.setItem(sessionStorageKey(roomId), String(created.id));
    setSessionId(created.id);
    setSamples([]);
    setControlActions([]);
    appendEvent(`新建实验会话 #${created.id}`);
  }, [appendEvent, roomId]);

  useEffect(() => {
    const key = sessionStorageKey(roomId);
    setSessionId(parseSessionId(window.localStorage.getItem(key)));
    const handleStorage = (event: StorageEvent) => {
      if (event.key === key) {
        setSessionId(parseSessionId(event.newValue));
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [roomId]);

  const stop = useCallback(() => {
    statsRef.current?.stop();
    observeRtcRef.current?.close();
    signalingRef.current?.close();
    managerRef.current?.close();
    void liveKitRef.current?.close();
    controllerRef.current = undefined;
    evaluatingControllerRef.current = false;
    mediaSourceRef.current.stop();
    localStream?.getTracks().forEach((track) => track.stop());
    remoteStream?.getTracks().forEach((track) => track.stop());
    statsRef.current = undefined;
    observeRtcRef.current = undefined;
    signalingRef.current = undefined;
    managerRef.current = undefined;
    liveKitRef.current = undefined;
    localStreamReadyRef.current = false;
    setLocalStream(undefined);
    setRemoteStream(undefined);
    setConnectionState("idle");
    setRole("unknown");
    setCurrentLevel("L4");
    setObserveRtcSummary(createObserveRtcSummary("closed", "ObserveRTC 监控已关闭"));
    roleRef.current = "unknown";
    appendEvent("停止当前连接");
  }, [appendEvent, localStream, remoteStream]);

  const recordControlAction = useCallback(
    async (action: ControlAction, activeSessionId?: number) => {
      setCurrentLevel(action.to_level);
      setControlActions((items) => [...items.slice(-49), action]);
      appendEvent(`控制动作：${action.from_level} → ${action.to_level}，${action.reason}`);
      const targetSessionId = activeSessionId ?? sessionId;
      if (targetSessionId) {
        try {
          await postControlAction(targetSessionId, action);
        } catch (error) {
          appendEvent(`控制动作入库失败：${error instanceof Error ? error.message : String(error)}`);
        }
      }
    },
    [appendEvent, sessionId]
  );

  const handleSignal = useCallback(
    async (message: SignalingMessage) => {
      appendEvent(`信令：${message.type}${message.peerId ? ` from ${message.peerId}` : ""}`);
      const manager = managerRef.current;
      if (!manager) return;

      if (message.type === "room-state" && roleRef.current === "sender" && localStreamReadyRef.current && message.peers?.length) {
        await manager.createOffer(message.peers[0]);
      }
      if (message.type === "peer-joined" && roleRef.current === "sender" && localStreamReadyRef.current) {
        await manager.createOffer(message.peerId);
      }
      if (message.type === "offer" && roleRef.current === "receiver") {
        await manager.handleOffer(message);
      }
      if (message.type === "answer") {
        await manager.handleAnswer(message);
      }
      if (message.type === "ice-candidate") {
        await manager.handleIceCandidate(message);
      }
    },
    [appendEvent]
  );

  const start = useCallback(
    async (nextRole: PeerRole) => {
      stop();
      const activeSessionId = await ensureSession();
      setRole(nextRole);
      roleRef.current = nextRole;

      if (transportModeRef.current === "livekit") {
        if (observabilityModeRef.current === "observertc") {
          setObserveRtcSummary(createObserveRtcSummary("unsupported", "LiveKit 模式使用 SDK getStats，ObserveRTC 当前接入 P2P PeerConnection"));
          appendEvent("ObserveRTC：LiveKit 模式暂不接入 client-monitor，保留 LiveKit SDK 指标采集");
        } else {
          setObserveRtcSummary(createObserveRtcSummary("off", "基础 getStats 指标采集"));
        }

        const manager = new LiveKitRoomManager(
          (stream) => {
            setRemoteStream(stream);
            appendEvent("LiveKit 收到远端视频流");
          },
          (state) => {
            setConnectionState(state);
            appendEvent(`连接状态：${state}`);
          },
          appendEvent
        );
        liveKitRef.current = manager;

        const auth = await createLiveKitToken(roomId, peerId, nextRole === "sender" ? "sender" : "receiver");
        await manager.connect(auth.url, auth.token);

        if (nextRole === "sender") {
          const stream = await mediaSourceRef.current.createStream(sourceMode, file);
          setLocalStream(stream);
          await manager.publishStream(stream);
          appendEvent(`LiveKit 发送端视频源：${sourceMode}`);

          const videoSender = manager.getVideoSender();
          if (videoSender && strategyRef.current !== "default") {
            controllerRef.current = new RuleBasedAdaptiveController(videoSender, peerId, "L3");
            try {
              const initialAction = await controllerRef.current.applyInitial(strategyRef.current, initialControlReason(strategyRef.current));
              await recordControlAction(initialAction, activeSessionId);
            } catch (error) {
              appendEvent(`初始化 LiveKit 控制器失败：${error instanceof Error ? error.message : String(error)}`);
            }
          } else {
            controllerRef.current = undefined;
            setCurrentLevel("L4");
          }
        }

        const provider = manager.getStatsProvider(nextRole);
        if (provider) {
          const collector = new StatsCollector(
            provider,
            activeSessionId,
            peerId,
            nextRole,
            (sample) => {
              setSamples((items) => [...items.slice(-179), sample]);
              if (nextRole === "sender" && (strategyRef.current === "rule-qoe" || strategyRef.current === "ai-qoe") && controllerRef.current && !evaluatingControllerRef.current) {
                evaluatingControllerRef.current = true;
                const evaluation =
                  strategyRef.current === "ai-qoe" ? controllerRef.current.evaluateAi(sample) : controllerRef.current.evaluate(sample);
                evaluation
                  .then((action) => {
                    if (action) void recordControlAction(action, activeSessionId);
                  })
                  .catch((error) => appendEvent(`LiveKit 自适应控制失败：${error instanceof Error ? error.message : String(error)}`))
                  .finally(() => {
                    evaluatingControllerRef.current = false;
                  });
              }
            },
            (error) => appendEvent(`LiveKit 指标采集错误：${error.message}`),
            (sample) => applyWeakProfile(sample, weakProfileRef.current)
          );
          statsRef.current = collector;
          collector.start(1000);
        } else {
          appendEvent("LiveKit 指标采集器未就绪");
        }

        appendEvent(`${nextRole === "sender" ? "LiveKit 发送端" : "LiveKit 接收端"}已启动`);
        return;
      }

      let signaling: SignalingClient;
      const manager = new PeerConnectionManager(
        (message) => signaling.send(message),
        (stream) => {
          setRemoteStream(stream);
          appendEvent("收到远端视频流");
        },
        (state) => {
          setConnectionState(state);
          appendEvent(`连接状态：${state}`);
        }
      );
      managerRef.current = manager;

      if (observabilityModeRef.current === "observertc") {
        try {
          const observeRtc = new ObserveRtcMonitor({
            peerId,
            roomId,
            sessionId: activeSessionId,
            role: nextRole === "sender" ? "sender" : "receiver",
            onSummary: setObserveRtcSummary,
            onEvent: appendEvent
          });
          observeRtcRef.current = observeRtc;
          observeRtc.start(manager.pc);
        } catch (error) {
          setObserveRtcSummary(createObserveRtcSummary("error", error instanceof Error ? error.message : String(error)));
          appendEvent(`ObserveRTC 接入失败：${error instanceof Error ? error.message : String(error)}`);
        }
      } else {
        setObserveRtcSummary(createObserveRtcSummary("off", "基础 getStats 指标采集"));
      }

      if (nextRole === "sender") {
        const stream = await mediaSourceRef.current.createStream(sourceMode, file);
        manager.addLocalStream(stream);
        setLocalStream(stream);
        localStreamReadyRef.current = true;
        appendEvent(`发送端视频源：${sourceMode}`);

        const videoSender = manager.getVideoSender();
        if (videoSender && strategyRef.current !== "default") {
          controllerRef.current = new RuleBasedAdaptiveController(videoSender, peerId, "L3");
          try {
            const initialAction = await controllerRef.current.applyInitial(strategyRef.current, initialControlReason(strategyRef.current));
            await recordControlAction(initialAction, activeSessionId);
          } catch (error) {
            appendEvent(`初始化控制器失败：${error instanceof Error ? error.message : String(error)}`);
          }
        } else {
          controllerRef.current = undefined;
          setCurrentLevel("L4");
        }
      }

      signaling = new SignalingClient(roomId, peerId, handleSignal, (status) => {
        setConnectionState(status);
        appendEvent(status);
      });
      signalingRef.current = signaling;
      signaling.connect();

      const collector = new StatsCollector(
        manager.pc,
        activeSessionId,
        peerId,
        nextRole,
        (sample) => {
          setSamples((items) => [...items.slice(-179), sample]);
          if (nextRole === "sender" && (strategyRef.current === "rule-qoe" || strategyRef.current === "ai-qoe") && controllerRef.current && !evaluatingControllerRef.current) {
            evaluatingControllerRef.current = true;
            const evaluation =
              strategyRef.current === "ai-qoe" ? controllerRef.current.evaluateAi(sample) : controllerRef.current.evaluate(sample);
            evaluation
              .then((action) => {
                if (action) void recordControlAction(action, activeSessionId);
              })
              .catch((error) => appendEvent(`自适应控制失败：${error instanceof Error ? error.message : String(error)}`))
              .finally(() => {
                evaluatingControllerRef.current = false;
              });
          }
        },
        (error) => appendEvent(`指标采集错误：${error.message}`),
        (sample) => applyWeakProfile(sample, weakProfileRef.current)
      );
      statsRef.current = collector;
      collector.start(1000);
      appendEvent(`${nextRole === "sender" ? "发送端" : "接收端"}已启动`);
    },
    [appendEvent, ensureSession, file, handleSignal, peerId, recordControlAction, roomId, sourceMode, stop]
  );

  const startWithFeedback = useCallback(
    async (nextRole: PeerRole) => {
      try {
        await start(nextRole);
      } catch (error) {
        setConnectionState("error");
        appendEvent(`${nextRole === "sender" ? "发送端" : "接收端"}启动失败：${errorMessage(error)}`);
      }
    },
    [appendEvent, start]
  );

  useEffect(
    () => () => {
      statsRef.current?.stop();
      observeRtcRef.current?.close();
      signalingRef.current?.close();
      managerRef.current?.close();
      void liveKitRef.current?.close();
      controllerRef.current = undefined;
      mediaSourceRef.current.stop();
    },
    []
  );

  const roleText = useMemo(() => {
    if (role === "sender") return "发送端";
    if (role === "receiver") return "接收端";
    return "未启动";
  }, [role]);

  return (
    <main className="lab-shell">
      <header className="topbar">
        <div>
          <h1>WebRTC QoE Lab</h1>
          <p>实时视频传输、质量感知与 Dashboard</p>
        </div>
        <div className="status-pill">
          <Cable size={18} />
          <span>{connectionState}</span>
        </div>
      </header>

      <section className="control-strip">
        <label>
          房间
          <input value={roomId} onChange={(event) => setRoomId(event.target.value)} />
        </label>
        <label>
          会话 ID
          <input
            value={sessionId ?? ""}
            onChange={(event) => {
              const value = parseSessionId(event.target.value);
              setSessionId(value);
              const key = sessionStorageKey(roomId);
              if (value) {
                window.localStorage.setItem(key, String(value));
              } else {
                window.localStorage.removeItem(key);
              }
            }}
            placeholder="自动创建"
          />
        </label>
        <label>
          传输模式
          <select value={transportMode} onChange={(event) => setTransportMode(event.target.value as TransportMode)}>
            <option value="p2p">P2P Lab</option>
            <option value="livekit">LiveKit SFU</option>
          </select>
        </label>
        <label>
          视频源
          <select value={sourceMode} onChange={(event) => setSourceMode(event.target.value as SourceMode)}>
            <option value="canvas">Canvas 合成视频</option>
            <option value="file">本地视频文件</option>
          </select>
        </label>
        <label>
          控制策略
          <select value={strategy} onChange={(event) => setStrategy(event.target.value as ControlStrategy)}>
            <option value="default">Default 浏览器默认</option>
            <option value="fixed-l3">Fixed L3 固定质量</option>
            <option value="rule-qoe">Rule-QoE 规则自适应</option>
            <option value="ai-qoe">AI-QoE 场景预测</option>
          </select>
        </label>
        <label>
          监控增强
          <select value={observabilityMode} onChange={(event) => setObservabilityMode(event.target.value as ObservabilityMode)}>
            <option value="basic">基础 getStats</option>
            <option value="observertc">ObserveRTC 高级监控</option>
          </select>
        </label>
        <label>
          弱网指标模拟
          <select value={weakProfile} onChange={(event) => setWeakProfile(event.target.value as WeakProfile)}>
            <option value="off">关闭</option>
            <option value="mild-delay">轻度延迟</option>
            <option value="random-loss">随机丢包</option>
            <option value="bandwidth-drop">带宽下降</option>
            <option value="mixed">混合弱网</option>
          </select>
        </label>
        <label className={sourceMode === "file" ? "" : "disabled-field"}>
          文件
          <input type="file" accept="video/*" disabled={sourceMode !== "file"} onChange={(event) => setFile(event.target.files?.[0])} />
        </label>
        <button className="secondary" type="button" onClick={() => void resetSession()}>
          <RefreshCw size={16} />
          新建会话
        </button>
      </section>

      <section className="action-row">
        <button type="button" onClick={() => void startWithFeedback("sender")}>
          <Send size={18} />
          启动发送端
        </button>
        <button type="button" onClick={() => void startWithFeedback("receiver")}>
          <Play size={18} />
          启动接收端
        </button>
        <button className="danger" type="button" onClick={stop}>
          <CircleStop size={18} />
          停止
        </button>
        <div className="peer-meta">
          <FlaskConical size={17} />
          <span>Peer: {peerId}</span>
          <span>Role: {roleText}</span>
        </div>
      </section>

      <section className="video-grid">
        <VideoPanel title="本地视频" stream={localStream} muted placeholder="接收端没有本地视频源" />
        <VideoPanel title="远端视频" stream={remoteStream} placeholder="等待远端视频流" />
      </section>

      <section className="dashboard-grid">
        <QualityGauge qoe={latestSample?.qoe_score} />
        <MetricCards sample={latestSample} />
      </section>

      <ControllerPanel
        role={role}
        strategy={strategy}
        weakProfile={weakProfile}
        levelId={currentLevel}
        lastAction={controlActions.at(-1)}
        actionCount={controlActions.length}
      />

      <ObserveRtcPanel mode={observabilityMode} transportMode={transportMode} summary={observeRtcSummary} />

      <section className="chart-section">
        <div className="panel-heading">
          <Video size={18} />
          <span>实时指标曲线</span>
        </div>
        <MetricChart samples={samples} />
      </section>

      <ExperimentPanel sessionId={sessionId} samples={samples} actions={controlActions} />

      <EventLog events={events} />
    </main>
  );
}
