import type { SignalingMessage } from "../types";

export class PeerConnectionManager {
  readonly pc: RTCPeerConnection;
  private remoteStream = new MediaStream();
  private videoSender?: RTCRtpSender;

  constructor(
    private readonly sendSignal: (message: SignalingMessage) => void,
    private readonly onRemoteStream: (stream: MediaStream) => void,
    private readonly onState: (state: string) => void
  ) {
    this.pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
    });
    this.bindEvents();
  }

  addLocalStream(stream: MediaStream) {
    stream.getTracks().forEach((track) => {
      const sender = this.pc.addTrack(track, stream);
      if (track.kind === "video") {
        this.videoSender = sender;
      }
    });
  }

  getVideoSender() {
    return this.videoSender;
  }

  async createOffer(targetPeerId?: string) {
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.sendSignal({ type: "offer", targetPeerId, payload: offer });
  }

  async handleOffer(message: SignalingMessage) {
    const description = message.payload as RTCSessionDescriptionInit;
    await this.pc.setRemoteDescription(description);
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    this.sendSignal({ type: "answer", targetPeerId: message.peerId, payload: answer });
  }

  async handleAnswer(message: SignalingMessage) {
    const description = message.payload as RTCSessionDescriptionInit;
    if (this.pc.signalingState !== "stable") {
      await this.pc.setRemoteDescription(description);
    }
  }

  async handleIceCandidate(message: SignalingMessage) {
    const candidate = message.payload as RTCIceCandidateInit | null;
    if (candidate) {
      await this.pc.addIceCandidate(candidate);
    }
  }

  close() {
    this.pc.close();
    this.remoteStream.getTracks().forEach((track) => track.stop());
  }

  private bindEvents() {
    this.pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal({ type: "ice-candidate", payload: event.candidate.toJSON() });
      }
    };
    this.pc.ontrack = (event) => {
      event.streams[0]?.getTracks().forEach((track) => this.remoteStream.addTrack(track));
      this.onRemoteStream(this.remoteStream);
    };
    this.pc.onconnectionstatechange = () => this.onState(this.pc.connectionState);
    this.pc.oniceconnectionstatechange = () => this.onState(`ice-${this.pc.iceConnectionState}`);
  }
}
