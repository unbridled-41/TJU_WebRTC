export function clamp(value: number, minimum = 0, maximum = 100) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function calculateQoe(input: {
  packetLossRate?: number;
  rttMs?: number;
  jitterMs?: number;
  fps?: number;
  targetFps?: number;
  droppedFrameRate?: number;
  receivingBitrate?: number;
  targetBitrate?: number;
}) {
  const targetFps = input.targetFps ?? 30;
  const targetBitrate = input.targetBitrate ?? 1_000_000;
  let score = 100;

  score -= Math.min(35, Math.max(0, input.packetLossRate ?? 0) * 100 * 10);

  const rtt = Math.max(0, input.rttMs ?? 0);
  if (rtt > 150) score -= Math.min(20, ((rtt - 150) / 250) * 20);

  const jitter = Math.max(0, input.jitterMs ?? 0);
  if (jitter > 30) score -= Math.min(15, ((jitter - 30) / 120) * 15);

  const fps = Math.max(0, input.fps ?? targetFps);
  if (targetFps > 0 && fps < targetFps) score -= Math.min(20, ((targetFps - fps) / targetFps) * 20);

  score -= Math.min(20, Math.max(0, input.droppedFrameRate ?? 0) * 100);

  const bitrate = Math.max(0, input.receivingBitrate ?? targetBitrate);
  if (targetBitrate > 0 && bitrate < targetBitrate * 0.65) {
    score -= Math.min(15, ((targetBitrate * 0.65 - bitrate) / (targetBitrate * 0.65)) * 15);
  }

  return Math.round(clamp(score) * 100) / 100;
}

export function qualityLabel(qoe?: number) {
  if (qoe === undefined) return "No Data";
  if (qoe >= 85) return "Excellent";
  if (qoe >= 70) return "Good";
  if (qoe >= 50) return "Fair";
  if (qoe >= 30) return "Poor";
  return "Bad";
}

