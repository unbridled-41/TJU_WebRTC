import type { SignalingMessage } from "../types";

export class SignalingClient {
  private ws?: WebSocket;

  constructor(
    private readonly roomId: string,
    private readonly peerId: string,
    private readonly onMessage: (message: SignalingMessage) => void,
    private readonly onStatus: (status: string) => void
  ) {}

  connect() {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const url = `${protocol}://${window.location.host}/ws/signaling/${encodeURIComponent(this.roomId)}/${encodeURIComponent(this.peerId)}`;
    this.ws = new WebSocket(url);
    this.ws.onopen = () => this.onStatus("signaling-connected");
    this.ws.onclose = () => this.onStatus("signaling-closed");
    this.ws.onerror = () => this.onStatus("signaling-error");
    this.ws.onmessage = (event) => this.onMessage(JSON.parse(event.data));
  }

  send(message: SignalingMessage) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ roomId: this.roomId, peerId: this.peerId, ...message }));
  }

  close() {
    this.ws?.close();
    this.ws = undefined;
  }
}

