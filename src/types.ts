export type PeerRole = "sender" | "receiver" | "unknown";

export type SourceMode = "canvas" | "file";

export type TransportMode = "p2p" | "livekit";

export type ControlStrategy = "default" | "fixed-l3" | "rule-qoe" | "ai-qoe";

export type ObservabilityMode = "basic" | "observertc";

export type WeakProfile = "off" | "mild-delay" | "random-loss" | "bandwidth-drop" | "mixed";

export type SignalingMessage = {
  type: string;
  roomId?: string;
  peerId?: string;
  targetPeerId?: string;
  payload?: unknown;
  peers?: string[];
};

export type MetricSample = {
  peer_id: string;
  role: PeerRole;
  direction: "outbound" | "inbound" | "both" | "unknown";
  timestamp: number;
  raw: Record<string, unknown>;
  sending_bitrate?: number;
  receiving_bitrate?: number;
  available_outgoing_bitrate?: number;
  packet_loss_rate?: number;
  rtt_ms?: number;
  jitter_ms?: number;
  fps?: number;
  width?: number;
  height?: number;
  frames_dropped?: number;
  dropped_frame_rate?: number;
  freeze_count?: number;
  qoe_score?: number;
};

export type QualityLevelId = "L0" | "L1" | "L2" | "L3" | "L4";

export type QualityLevel = {
  id: QualityLevelId;
  label: string;
  width: number;
  height: number;
  maxBitrate: number;
  maxFramerate: number;
  scaleResolutionDownBy: number;
};

export type ControlAction = {
  peer_id: string;
  strategy: ControlStrategy;
  from_level?: QualityLevelId;
  to_level: QualityLevelId;
  max_bitrate: number;
  max_framerate: number;
  scale_resolution_down_by: number;
  reason: string;
  qoe_score?: number;
  rtt_ms?: number;
  packet_loss_rate?: number;
  timestamp: number;
};

export type Session = {
  id: number;
  room_id: string;
  mode: string;
  label?: string | null;
  strategy?: ControlStrategy;
  weak_profile?: WeakProfile;
  notes?: string | null;
  started_at: string;
  ended_at?: string | null;
};

export type SessionSummary = {
  session_id: number;
  room_id?: string | null;
  label?: string | null;
  strategy?: ControlStrategy | string | null;
  weak_profile?: WeakProfile | string | null;
  sample_count: number;
  action_count: number;
  avg_qoe?: number | null;
  min_qoe?: number | null;
  max_qoe?: number | null;
  avg_rtt_ms?: number | null;
  avg_jitter_ms?: number | null;
  avg_packet_loss_rate?: number | null;
  avg_sending_bitrate?: number | null;
  avg_receiving_bitrate?: number | null;
  avg_fps?: number | null;
  poor_time_ratio?: number | null;
  duration_s?: number | null;
};

export type Comparison = {
  sessions: SessionSummary[];
};

export type LiveKitToken = {
  url: string;
  token: string;
  room_id: string;
  identity: string;
  expires_in: number;
};
