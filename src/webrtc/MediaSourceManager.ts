import type { SourceMode } from "../types";

export class MediaSourceManager {
  private canvasAnimationId?: number;
  private videoElement?: HTMLVideoElement;

  async createStream(mode: SourceMode, file?: File): Promise<MediaStream> {
    if (mode === "file" && file) {
      return this.createFileStream(file);
    }
    return this.createCanvasStream();
  }

  stop() {
    if (this.canvasAnimationId) {
      cancelAnimationFrame(this.canvasAnimationId);
      this.canvasAnimationId = undefined;
    }
    if (this.videoElement) {
      this.videoElement.pause();
      this.videoElement.src = "";
      this.videoElement = undefined;
    }
  }

  private createCanvasStream() {
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建 Canvas 视频源");

    let frame = 0;
    const draw = () => {
      frame += 1;
      const t = performance.now() / 1000;
      const x = 80 + ((Math.sin(t * 1.4) + 1) / 2) * 960;
      const y = 120 + ((Math.cos(t * 1.1) + 1) / 2) * 420;

      const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      gradient.addColorStop(0, "#0f172a");
      gradient.addColorStop(0.45, "#164e63");
      gradient.addColorStop(1, "#3f6212");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = "rgba(255,255,255,0.09)";
      for (let i = 0; i < canvas.width; i += 80) ctx.fillRect(i, 0, 1, canvas.height);
      for (let i = 0; i < canvas.height; i += 80) ctx.fillRect(0, i, canvas.width, 1);

      ctx.fillStyle = "#f97316";
      ctx.fillRect(x, y, 180, 120);
      ctx.fillStyle = "#22c55e";
      ctx.beginPath();
      ctx.arc(230 + ((Math.cos(t * 1.7) + 1) / 2) * 780, 520, 58, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "36px system-ui, sans-serif";
      ctx.fillText("WebRTC QoE Lab - Canvas Test Source", 48, 76);
      ctx.font = "28px system-ui, sans-serif";
      ctx.fillText(`Frame: ${frame}`, 48, 132);
      ctx.fillText(`Time: ${new Date().toLocaleTimeString()}`, 48, 178);
      ctx.fillText("1280 x 720 / 30fps synthetic stream", 48, 224);

      this.canvasAnimationId = requestAnimationFrame(draw);
    };
    draw();

    return canvas.captureStream(30);
  }

  private async createFileStream(file: File) {
    const video = document.createElement("video");
    video.src = URL.createObjectURL(file);
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    await video.play();
    this.videoElement = video;
    const stream = (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.();
    if (!stream) throw new Error("当前浏览器不支持 video.captureStream()");
    return stream;
  }
}
