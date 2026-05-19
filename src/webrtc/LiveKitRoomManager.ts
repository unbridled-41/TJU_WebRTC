import {
  ConnectionState,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication
} from "livekit-client";

import type { PeerRole } from "../types";

export type LiveKitStatsProvider = {
  getStats: () => Promise<RTCStatsReport>;
};

export class LiveKitRoomManager {
  readonly room: Room;
  private remoteStream = new MediaStream();
  private localVideoTrack?: MediaStreamTrack;
  private localVideoSender?: RTCRtpSender;

  constructor(
    private readonly onRemoteStream: (stream: MediaStream) => void,
    private readonly onState: (state: string) => void,
    private readonly onEvent: (message: string) => void
  ) {
    this.room = new Room({
      adaptiveStream: true,
      dynacast: true
    });
    this.bindEvents();
  }

  async connect(url: string, token: string) {
    this.onState("livekit-connecting");
    await this.room.connect(url, token, { autoSubscribe: true });
    this.onState(`livekit-${this.room.state}`);
  }

  async publishStream(stream: MediaStream) {
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) {
      throw new Error("LiveKit SFU 模式需要一个视频 track");
    }
    this.localVideoTrack = videoTrack;
    const localTrack = new LocalVideoTrack(videoTrack, undefined, false);
    await this.room.localParticipant.publishTrack(localTrack, {
      source: Track.Source.Camera,
      simulcast: true
    });
    this.localVideoSender = this.findVideoSender(videoTrack);
    this.onEvent("LiveKit 已发布本地视频 track");
  }

  getVideoSender() {
    this.localVideoSender = this.localVideoSender ?? this.findVideoSender(this.localVideoTrack);
    return this.localVideoSender;
  }

  getStatsProvider(role: PeerRole): LiveKitStatsProvider | undefined {
    return {
      getStats: async () => {
        const manager = this.room.engine.pcManager;
        const transport = role === "receiver" ? manager?.subscriber ?? manager?.publisher : manager?.publisher;
        if (!transport) {
          throw new Error("LiveKit peer connection is not ready");
        }
        return transport.getStats();
      }
    };
  }

  async close() {
    await this.room.disconnect(true);
    this.remoteStream.getTracks().forEach((track) => track.stop());
  }

  private bindEvents() {
    this.room
      .on(RoomEvent.ConnectionStateChanged, (state: ConnectionState) => {
        this.onState(`livekit-${state}`);
      })
      .on(RoomEvent.Disconnected, () => {
        this.onState("livekit-disconnected");
      })
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _publication: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (track.kind !== Track.Kind.Video) return;
        this.remoteStream.addTrack(track.mediaStreamTrack);
        this.onRemoteStream(this.remoteStream);
        this.onEvent(`LiveKit 订阅远端视频：${participant.identity}`);
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        this.remoteStream.removeTrack(track.mediaStreamTrack);
        this.onRemoteStream(this.remoteStream);
      })
      .on(RoomEvent.ParticipantConnected, (participant: RemoteParticipant) => {
        this.onEvent(`LiveKit participant joined：${participant.identity}`);
      })
      .on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
        this.onEvent(`LiveKit participant left：${participant.identity}`);
      });
  }

  private findVideoSender(track?: MediaStreamTrack) {
    if (!track) return undefined;
    const publisher = this.room.engine.pcManager?.publisher;
    return publisher?.getSenders().find((sender) => sender.track === track);
  }
}
