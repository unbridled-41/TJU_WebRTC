import type { Comparison, ControlAction, ControlStrategy, LiveKitToken, MetricSample, PeerRole, Session, SessionSummary, WeakProfile } from "../types";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

async function buildErrorMessage(response: Response, fallback: string) {
  const text = await response.text();
  if (!text) return `${fallback}：${response.status}`;
  try {
    const body = JSON.parse(text) as { detail?: unknown };
    if (typeof body.detail === "string") return `${fallback}：${response.status} ${body.detail}`;
  } catch {
    return `${fallback}：${response.status} ${text}`;
  }
  return `${fallback}：${response.status} ${text}`;
}

export async function createSession(
  roomId: string,
  options: { label?: string; mode?: string; strategy?: ControlStrategy; weakProfile?: WeakProfile; notes?: string } = {}
): Promise<Session> {
  const response = await fetch(`${API_BASE}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      room_id: roomId,
      mode: options.mode ?? "local",
      label: options.label,
      strategy: options.strategy ?? "default",
      weak_profile: options.weakProfile ?? "off",
      notes: options.notes
    })
  });
  if (!response.ok) {
    throw new Error(await buildErrorMessage(response, "创建会话失败"));
  }
  return response.json();
}

export async function postStats(sessionId: number, sample: MetricSample) {
  const response = await fetch(`${API_BASE}/api/sessions/${sessionId}/stats`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sample)
  });
  if (!response.ok) {
    throw new Error(await buildErrorMessage(response, "提交指标失败"));
  }
  return response.json();
}

export async function postControlAction(sessionId: number, action: ControlAction) {
  const response = await fetch(`${API_BASE}/api/sessions/${sessionId}/control-actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action)
  });
  if (!response.ok) {
    throw new Error(await buildErrorMessage(response, "提交控制动作失败"));
  }
  return response.json();
}

export async function listSessions(limit = 30): Promise<Session[]> {
  const response = await fetch(`${API_BASE}/api/sessions?limit=${limit}`);
  if (!response.ok) {
    throw new Error(await buildErrorMessage(response, "获取实验列表失败"));
  }
  return response.json();
}

export async function getSummary(sessionId: number): Promise<SessionSummary> {
  const response = await fetch(`${API_BASE}/api/sessions/${sessionId}/summary`);
  if (!response.ok) {
    throw new Error(await buildErrorMessage(response, "获取实验摘要失败"));
  }
  return response.json();
}

export async function compareSessions(sessionIds: number[]): Promise<Comparison> {
  const params = sessionIds.map((id) => `session_ids=${encodeURIComponent(id)}`).join("&");
  const response = await fetch(`${API_BASE}/api/compare?${params}`);
  if (!response.ok) {
    throw new Error(await buildErrorMessage(response, "实验对比失败"));
  }
  return response.json();
}

export function statsCsvUrl(sessionId: number) {
  return `${API_BASE}/api/sessions/${sessionId}/stats.csv`;
}

export function reportMarkdownUrl(sessionId: number) {
  return `${API_BASE}/api/sessions/${sessionId}/report.md`;
}

export async function createLiveKitToken(roomId: string, peerId: string, role: Exclude<PeerRole, "unknown">): Promise<LiveKitToken> {
  const response = await fetch(`${API_BASE}/api/livekit/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      room_id: roomId,
      peer_id: peerId,
      role
    })
  });
  if (!response.ok) {
    throw new Error(await buildErrorMessage(response, "获取 LiveKit token 失败"));
  }
  return response.json();
}
