# WebRTC 实时视频传输质量感知与自适应优化平台实现方案

生成日期：2026-05-10  
适用课程：《下一代互联网技术与实践》结课大作业  
建议作业类别：第一类，新型网络协议/框架分析与实现  

> 当前实现状态见：[项目进度与测试记录.md](</C:/Users/yangz/Desktop/Internet_technology/docs/项目进度与测试记录.md>)。后续每次完成一轮代码修改，都会同步更新该文档。

## 1. 项目定位

### 1.1 推荐题目

建议最终题目使用：

> **AI 赋能的 WebRTC 实时视频传输质量感知与自适应优化平台**

报告中可以写得更学术一点：

> **基于时序预测的 WebRTC 实时视频 QoE 感知与自适应传输优化平台设计与实现**

### 1.2 为什么这个题能做

这个题可以做，而且比较适合一个月的大作业。它不是单纯写一个视频通话 Demo，而是做成一个完整实验平台：

- 底层有 WebRTC 实时视频传输，协议相关性强。
- 中间有 WebRTC `getStats()` 指标采集，能体现网络质量监测。
- 上层有 QoE 评分、自适应码率/帧率/分辨率控制，能体现自己的算法设计。
- 后续加入 DNN/LSTM/Transformer 做网络质量或 QoE 短期预测，能体现 AI 赋能网络。
- 前端 Dashboard、实验对比图、报告导出都很适合展示。

最重要的是：这个项目的代码可以分阶段写出来。即使 AI 模块最后效果一般，基础平台也已经是一个完整可运行项目；如果 AI 模块效果好，它会成为报告里的主要创新点。

### 1.3 建议路线

不要一开始就把所有重点放在 AI 上。正确路线是：

1. 先实现 **WebRTC 实时视频传输 + 指标采集 + Dashboard**。
2. 再实现 **规则型自适应控制器**，作为可解释 baseline。
3. 最后加入 **AI 时序预测模型**，与规则策略对比。

这样项目风险最低，也最容易写出“工作量”和“创新点”。

## 2. 与老师选题的对应关系

这个项目可以同时覆盖老师给出的多个参考方向：

| 老师参考方向 | 本项目对应内容 |
|---|---|
| WebRTC 协议分析，以及基于 WebRTC 的视频传输实现 | 项目主线，直接实现 WebRTC 视频传输。 |
| 实时网络质量监控/异常流量检测的方法分析与实现 | 实时采集 RTT、jitter、丢包、码率、帧率、冻结等指标。 |
| AI/GNN/DNN/Transformer/LLM 等赋能的网络设计和优化 | 用 DNN/LSTM/Transformer 做 QoE 预测和自适应策略增强。 |
| 新型网络协议/框架分析与实现 | WebRTC 涉及 ICE、STUN/TURN、DTLS、SRTP、RTP/RTCP、SCTP DataChannel 等协议组件。 |

因此，这个题不是偏离老师要求，而是把多个方向融合成一个工程化平台。

## 3. 成熟项目与可借鉴资源调研

### 3.1 底层 WebRTC 实现与学习参考

| 项目/资源 | 地址 | 可借鉴点 | 是否建议直接作为底座 |
|---|---|---|---|
| aiortc | [aiortc documentation](https://aiortc.readthedocs.io/en/stable/index.html) | Python WebRTC/ORTC 实现，API 接近浏览器 WebRTC，代码可读性高，适合理解协议栈和服务端媒体处理。 | 可作为可选服务端处理模块，但初版不必依赖。 |
| Pion WebRTC | [pion/webrtc](https://github.com/pion/webrtc) | Go 语言 WebRTC 实现，成熟、跨平台，很多生产级项目使用。 | 可作为学习和未来扩展参考，初版不建议用 Go 增加复杂度。 |
| WebRTC Samples | [webrtc.github.io/samples](https://webrtc.github.io/samples/) | 官方 WebRTC API 示例，适合参考 `RTCPeerConnection`、`getUserMedia`、stats 等基础写法。 | 可以复用基础 API 写法，再整合进自己的实验平台。 |
| MDN WebRTC Protocols | [Introduction to WebRTC protocols](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols.) | ICE、STUN、TURN、SDP、多方会议等协议说明。 | 报告中可作为协议解释参考。 |

### 3.2 大型 WebRTC/SFU 系统参考

| 项目 | 地址 | 可借鉴点 | 本项目如何使用 |
|---|---|---|---|
| LiveKit | [livekit/livekit](https://github.com/livekit/livekit) | 开源 WebRTC SFU，支持多用户会议、Simulcast、SVC、带宽估计和选择性订阅。 | 可参考其生产级架构；后续也可作为扩展对照或二次开发底座。 |
| mediasoup | [mediasoup overview](https://mediasoup.org/documentation/overview/) | 典型 SFU 架构，强调低层 API 和媒体转发。 | 报告中可对比 P2P 与 SFU 架构。 |
| Janus | [Janus WebRTC Server](https://janus.conf.meetecho.com/docs) | 通用 WebRTC Server，插件化架构。 | 参考插件化设计，不作为主实现。 |
| Jitsi Meet | [jitsi-meet](https://github.com/jitsi/jitsi-meet) | 完整开源视频会议系统。 | 可参考功能形态、监控指标和会议体验设计。 |
| coturn | [coturn/coturn](https://github.com/coturn/coturn) | 常用开源 STUN/TURN Server。 | 可作为实验环境组件，用于 NAT/relay 和网络扰动实验。 |

大型系统可以大胆参考和复用其中成熟的设计思想或局部代码，但第一版主线仍建议自己写一个轻量 P2P 实验平台。原因不是担心“不能用开源”，而是 LiveKit/Jitsi/mediasoup 这类项目部署链路长、模块复杂，直接以它们为主体会让开发重点从“质量感知、自适应优化、AI 预测”偏移到环境配置和大型系统调试上。等本项目核心平台跑通后，再把它们作为对照实验或扩展底座会更稳。

### 3.3 WebRTC 监控、QoE 与实验参考

| 项目/论文 | 地址 | 可借鉴点 |
|---|---|---|
| ObserveRTC | [observertc.org](https://observertc.org/) | 开源 WebRTC 监控方案，强调客户端监控、服务端分析、统一 schema、实时分析。 |
| Peermetrics | [peermetrics/peermetrics](https://github.com/peermetrics/peermetrics) | 自托管 WebRTC 监控系统，包含采集、入库、可视化 Dashboard 的思路。 |
| rtcStats | [rtcstats.com](https://www.rtcstats.com/) | WebRTC stats 处理与问题诊断思路。 |
| webrtc-benchmark | [codeurjc/webrtc-benchmark](https://github.com/codeurjc/webrtc-benchmark) | 自动评估 WebRTC 延迟、jitter、丢包等参数。 |
| elastest-webrtc-qoe-meter | [elastest/webrtc-qoe-meter](https://github.com/elastest/elastest-webrtc-qoe-meter) | WebRTC QoE 测试流程，包含输入生成、系统评估、QoE 计算。 |
| VCAML | [noise-lab/vcaml](https://github.com/noise-lab/vcaml) | IMC 2023 相关工作，用机器学习估计 WebRTC 视频 QoE 指标。 |
| Mamba | [Mamba: Bringing Multi-Dimensional ABR to WebRTC](https://arxiv.org/abs/2308.03643) | 多维 ABR 思路，用强化学习联合调整 QP、分辨率、帧率以优化 QoE。 |

这些资源很适合作为报告里的“相关工作”和“设计参考”。我们的实现不做完整复现，而是做课程项目可控版：采集 WebRTC stats，建立 QoE 分数，先写规则控制，再用轻量时序模型增强。

### 3.4 网络扰动工具

| 工具 | 地址 | 用途 |
|---|---|---|
| Linux tc/netem | [tc-netem man page](https://www.man7.org/linux/man-pages/man8/netem.8.html) | 在 Linux 上模拟延迟、抖动、丢包、乱序、限速等网络条件。 |
| clumsy | [jagt/clumsy](https://github.com/jagt/clumsy) | Windows 上模拟延迟、丢包、篡改、重复、乱序等网络问题。 |
| Edge/Chrome DevTools Throttling | [Microsoft Edge throttling docs](https://learn.microsoft.com/en-us/microsoft-edge/devtools/settings/throttling) | 浏览器内调试网络节流，部分参数可用于 WebRTC 测试。 |
| coturn + forced relay | [coturn](https://github.com/coturn/coturn) | 强制 WebRTC 走 TURN relay 后，在 relay 节点上施加网络扰动。 |

考虑你当前有一台 Windows 台式机和一台 Mac，最现实的方案是：

1. 第一阶段只使用 Windows 本机，双浏览器窗口或双标签页跑通 P2P。
2. Windows 本机没有摄像头也没有问题，优先用 Canvas 合成视频和本地视频文件作为视频源。
3. Windows 单机跑通后，使用 clumsy 做本机弱网扰动实验。
4. 第二阶段扩展到 Windows + Mac，同一局域网下做跨设备、跨浏览器测试。
5. 如果需要更规范实验，再用 WSL/Docker + coturn + `tc netem` 做 TURN relay 扰动。

## 4. 项目总体目标

### 4.1 基础目标

实现一个可运行的 WebRTC 实时视频传输平台，支持：

- 创建房间
- 发送端推流
- 接收端播放
- WebSocket 信令
- ICE candidate 交换
- Canvas 合成视频、本地测试视频推流，摄像头作为可选增强
- DataChannel 传输控制消息

### 4.2 质量感知目标

实时采集和展示 WebRTC 连接质量：

- RTT
- jitter
- packet loss
- bitrate
- available outgoing bitrate
- target bitrate
- frame rate
- resolution
- dropped frames
- freeze/卡顿指标
- codec
- candidate pair 类型，host/srflx/relay

### 4.3 自适应优化目标

根据网络状态动态调整：

- 发送码率 `maxBitrate`
- 最大帧率 `maxFramerate`
- 分辨率缩放 `scaleResolutionDownBy`
- 或通过 `MediaStreamTrack.applyConstraints()` 调整采集参数

并对比：

1. 浏览器默认 WebRTC 控制策略
2. 固定码率策略
3. 自己设计的规则型 QoE 自适应策略
4. AI 预测增强策略

### 4.4 AI 赋能目标

基于历史 WebRTC 指标序列，训练一个轻量模型预测未来短时间的 QoE 或网络状态：

- 输入：最近 5-10 秒的 WebRTC 指标序列
- 输出：未来 3 秒 QoE 分数、网络状态类别，或推荐控制动作
- 模型：先做 MLP/DNN，再做 LSTM/GRU 或 Transformer Encoder
- 目标：让自适应控制提前响应，而不是等质量已经变差才降码率

### 4.5 展示目标

最终系统要能录屏展示：

1. 视频实时传输
2. 网络指标实时变化
3. 开启网络扰动后指标恶化
4. 自适应策略自动降码率/降帧率/降分辨率
5. 网络恢复后逐步提升质量
6. AI 预测曲线和策略动作
7. 自动导出实验报告

## 5. 技术栈建议

### 5.1 推荐技术栈

| 层 | 技术 |
|---|---|
| 前端 | React + Vite + TypeScript |
| 图表 | ECharts |
| WebRTC | 浏览器原生 `RTCPeerConnection`、`getUserMedia`、`getStats`、`canvas.captureStream()`、`video.captureStream()` |
| 信令 | WebSocket |
| 后端 | Python FastAPI |
| 数据库 | SQLite + SQLAlchemy |
| AI | PyTorch + scikit-learn |
| 实验脚本 | Python |
| 自动化测试 | pytest + Playwright |
| 报告导出 | Markdown/HTML |
| 网络扰动 | clumsy、tc/netem、coturn |

### 5.2 当前实验环境与阶段化路线

你当前的环境足够完成本项目：

| 设备 | 作用 |
|---|---|
| Windows 台式机 | 主开发机，运行后端、前端、数据库、AI 训练脚本；也作为本机发送端/接收端。 |
| Mac | 第二阶段作为真实远端客户端，用于跨设备、跨浏览器测试。 |
| Windows + Mac | 最终录屏和报告中的真实局域网测试环境。 |

开发顺序：

1. **Windows 单机双端测试**  
   Windows 同时运行后端、前端、Chrome 窗口 A 和 Chrome 窗口 B。A 作为发送端，B 作为接收端。这个阶段变量最少，适合快速开发和调试。

2. **Windows 单机弱网测试**  
   使用 clumsy 或浏览器 WebRTC 调试能力制造延迟、丢包、抖动，验证 stats、QoE 和自适应控制是否正常。

3. **Windows + Mac 跨设备测试**  
   Windows 运行后端和前端服务，Mac 通过局域网 IP 访问。验证真实局域网下的 ICE、视频传输、指标采集和跨浏览器差异。

4. **标准化实验增强**  
   如时间允许，再加入 coturn + WSL/Docker + `tc netem`，强制 WebRTC 走 TURN relay，使网络扰动更可控。

当前 Windows 台式机没有摄像头不影响项目开发。第一版视频源以 Canvas 合成视频和本地视频文件为主，摄像头只作为可选展示项。

### 5.3 成熟项目复用策略

本项目可以正常复用成熟 WebRTC 生态中的代码、库和设计。第一版仍建议自己写轻量 P2P 平台，主要是为了让开发范围可控：

- WebRTC 连接流程可以参考并改造 WebRTC Samples。
- stats 采集和 schema 可以参考 ObserveRTC、Peermetrics、rtcstats。
- QoE 和测试流程可以参考 webrtc-benchmark、elastest-webrtc-qoe-meter、VCAML。
- ABR 和 AI 优化思路可以参考 Mamba。
- 后续可把 LiveKit/mediasoup/Jitsi 作为 SFU 对照或二次开发底座。

项目的主体价值放在系统集成、指标采集、QoE 评分、自适应控制、AI 预测、实验对比和可视化展示上。

## 6. 系统总体架构

```mermaid
flowchart LR
    subgraph BrowserA["发送端浏览器"]
        A1["媒体源<br/>Canvas/本地视频/摄像头可选"]
        A2["RTCPeerConnection"]
        A3["StatsCollector"]
        A4["AdaptiveController"]
        A5["Dashboard UI"]
    end

    subgraph BrowserB["接收端浏览器"]
        B1["RTCPeerConnection"]
        B2["远端视频播放"]
        B3["Receiver StatsCollector"]
        B4["QoE反馈"]
    end

    subgraph Backend["FastAPI 后端"]
        S1["WebSocket 信令服务"]
        S2["Stats Ingestion API"]
        S3["Experiment Manager"]
        S4["QoE Engine"]
        S5["AI Inference Service"]
        S6["Report Exporter"]
        DB[("SQLite")]
    end

    subgraph Network["网络扰动层"]
        N1["clumsy / tc netem / TURN relay"]
    end

    A1 --> A2
    A2 <--> N1
    N1 <--> B1
    B1 --> B2
    A2 <--> S1
    B1 <--> S1
    A3 --> S2
    B3 --> S2
    S2 --> DB
    S2 --> S4
    S4 --> S5
    S5 --> A4
    A4 --> A2
    S3 --> S2
    DB --> S6
    S6 --> A5
```

## 7. 核心模块设计

### 7.1 信令服务

职责：

- 创建房间
- 加入房间
- 转发 offer
- 转发 answer
- 转发 ICE candidate
- 处理离开房间
- 广播连接状态

建议消息格式：

```json
{
  "type": "offer",
  "roomId": "room-001",
  "peerId": "sender-abc",
  "targetPeerId": "receiver-def",
  "payload": {
    "sdp": "...",
    "type": "offer"
  }
}
```

消息类型：

| type | 说明 |
|---|---|
| `join` | 加入房间 |
| `peer-joined` | 通知新 peer |
| `offer` | SDP offer |
| `answer` | SDP answer |
| `ice-candidate` | ICE candidate |
| `control` | 自适应控制或实验控制消息 |
| `leave` | 离开房间 |

### 7.2 WebRTC 客户端模块

前端封装 `PeerConnectionManager`：

```text
PeerConnectionManager
  createPeerConnection()
  attachLocalStream()
  createOffer()
  handleOffer()
  handleAnswer()
  addIceCandidate()
  setSenderEncoding()
  close()
```

关键配置：

```ts
const pc = new RTCPeerConnection({
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" }
  ],
  bundlePolicy: "balanced"
});
```

如果后期使用 TURN 实验：

```ts
const pc = new RTCPeerConnection({
  iceTransportPolicy: "relay",
  iceServers: [
    {
      urls: "turn:127.0.0.1:3478",
      username: "webrtc",
      credential: "webrtc-pass"
    }
  ]
});
```

### 7.3 媒体源模块

支持三种媒体源，但优先级需要按当前环境调整：

| 模式 | 是否必需 | 用途 |
|---|---|---|
| Canvas 合成视频 | 必做 | 不依赖摄像头和外部文件，适合 Windows 本机开发、自动化测试和稳定复现实验。 |
| 本地视频文件 | 推荐 | 画面更接近真实视频，实验可重复，适合最终对比实验。 |
| 摄像头 | 可选 | 录屏展示更自然，但不是项目必需条件。Mac 自带摄像头可作为后期真实演示来源。 |

推荐初版先实现 **Canvas 合成视频 + 本地视频文件**，不要求 Windows 台式机有摄像头。Canvas 合成视频可以画移动色块、时间戳、帧号、分辨率标尺，方便观察卡顿、降帧和清晰度变化。

Canvas 视频源示例：

```ts
const stream = canvas.captureStream(30);
```

本地视频文件视频源示例：

```ts
const stream = videoElement.captureStream();
```

这样即使完全没有摄像头，也可以完成 WebRTC 传输、弱网实验、自适应策略和 AI 数据采集。

### 7.4 StatsCollector 指标采集模块

使用 `RTCPeerConnection.getStats()` 每 1 秒采集一次。

参考标准：

- MDN：[`RTCPeerConnection.getStats()`](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/getStats)
- W3C：[`WebRTC Statistics API`](https://www.w3.org/TR/webrtc-stats/)

采集对象：

| stats type | 关键字段 |
|---|---|
| `outbound-rtp` | `bytesSent`、`packetsSent`、`framesEncoded`、`framesSent`、`framesPerSecond`、`qpSum`、`targetBitrate` |
| `inbound-rtp` | `bytesReceived`、`packetsReceived`、`packetsLost`、`jitter`、`framesDecoded`、`framesDropped`、`freezeCount` |
| `remote-inbound-rtp` | `roundTripTime`、`fractionLost`、`packetsLost` |
| `candidate-pair` | `currentRoundTripTime`、`availableOutgoingBitrate`、`availableIncomingBitrate`、`state` |
| `media-source` | `width`、`height`、`framesPerSecond` |
| `track` | 部分浏览器可提供帧率、分辨率、卡顿相关信息 |

派生指标：

| 指标 | 计算方式 |
|---|---|
| sending bitrate | `8 * delta(bytesSent) / deltaTime` |
| receiving bitrate | `8 * delta(bytesReceived) / deltaTime` |
| packet loss rate | `delta(packetsLost) / (delta(packetsLost) + delta(packetsReceived))` |
| fps | stats 中读取，缺失时用 `delta(framesDecoded)` 估计 |
| dropped frame rate | `delta(framesDropped) / delta(framesDecoded)` |
| jitter ms | `jitter * 1000` |
| RTT ms | `roundTripTime * 1000` 或 `currentRoundTripTime * 1000` |
| bitrate stability | 最近 N 秒 bitrate 标准差或变异系数 |

### 7.5 QoE 评分模块

由于课程项目很难做大规模主观评分，本项目采用“可解释的客观 QoE 代理分数”。

QoE 分数范围：0-100。

建议初版公式：

```text
QoE = 100
      - P_loss
      - P_rtt
      - P_jitter
      - P_freeze
      - P_fps
      - P_bitrate
      - P_resolution_switch
```

惩罚项示例：

| 惩罚项 | 设计 |
|---|---|
| `P_loss` | 丢包率每 1% 扣 8-12 分，上限 35。 |
| `P_rtt` | RTT 超过 150ms 开始扣分，上限 20。 |
| `P_jitter` | jitter 超过 30ms 开始扣分，上限 15。 |
| `P_freeze` | 出现 freeze 或 dropped frame 明显升高时扣分，上限 30。 |
| `P_fps` | FPS 低于目标帧率时按比例扣分，上限 20。 |
| `P_bitrate` | 实际码率低于目标码率太多时扣分，上限 15。 |
| `P_resolution_switch` | 频繁切换分辨率扣分，避免策略抖动。 |

质量等级：

| QoE | 等级 |
|---:|---|
| 85-100 | Excellent |
| 70-84 | Good |
| 50-69 | Fair |
| 30-49 | Poor |
| 0-29 | Bad |

报告中要说明：这不是主观 MOS，而是面向实验对比的 QoE proxy，优点是可复现、可解释、能用于控制器反馈。

### 7.6 规则型自适应控制器

初版控制器不要复杂，重点是稳定、可解释。

控制目标：

- 网络好时逐步提升质量。
- 网络差时及时降码率，减少卡顿和延迟。
- 避免频繁上下振荡。

控制动作：

| 动作 | WebRTC API |
|---|---|
| 调整码率 | `RTCRtpSender.getParameters()` + `setParameters()` 设置 `encodings[0].maxBitrate` |
| 调整帧率 | 设置 `encodings[0].maxFramerate`，或 `track.applyConstraints()` |
| 调整分辨率 | `scaleResolutionDownBy`，或重新应用采集 constraints |
| 暂停视频增强 | 降至低质量档位 |

参考 API：

- MDN：[`RTCRtpSender.setParameters()`](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpParameters/)

质量档位：

| 档位 | 分辨率 | FPS | 目标码率 |
|---|---|---:|---:|
| L0 | 320x180 | 10 | 180 kbps |
| L1 | 426x240 | 15 | 300 kbps |
| L2 | 640x360 | 20 | 600 kbps |
| L3 | 854x480 | 24 | 1000 kbps |
| L4 | 1280x720 | 30 | 1800 kbps |

控制逻辑：

```text
每 2 秒执行一次：
  读取最近 5 秒指标窗口
  计算 qoe、loss、rtt、jitter、fps、freeze

  如果 loss > 5% 或 rtt > 350ms 或 qoe < 50：
      降低 1-2 个质量档位
      设置 cooldown = 6 秒

  否则如果 loss > 2% 或 rtt > 220ms 或 qoe < 70：
      降低 1 个质量档位或保持
      设置 cooldown = 4 秒

  否则如果连续 10 秒 qoe > 85 且 loss < 1% 且 rtt < 150ms：
      提升 1 个质量档位

  否则：
      保持当前档位
```

防抖机制：

- 降档可以快，升档要慢。
- 每次动作后设置 cooldown。
- 最近 N 秒变化太频繁时暂时冻结档位。
- 如果浏览器不支持某个参数，降级使用 `maxBitrate` 单变量控制。

### 7.7 AI 预测增强模块

AI 模块建议作为第二阶段实现。核心不是追求复杂，而是让它能稳定跑出对比结果。

#### 7.7.1 任务定义

任务 A：QoE 短期预测。

```text
输入：最近 10 秒 WebRTC 指标序列
输出：未来 3 秒平均 QoE
```

任务 B：网络状态分类。

```text
输入：最近 10 秒 WebRTC 指标序列
输出：normal / congested / lossy / high-delay / unstable
```

任务 C：控制动作推荐。

```text
输入：最近 10 秒 WebRTC 指标序列 + 当前质量档位
输出：upgrade / hold / downgrade
```

建议先做任务 A 和任务 B。任务 C 可以用预测结果映射，不一定直接训练控制策略。

#### 7.7.2 输入特征

每秒一个 sample，窗口长度 10 秒：

```text
[
  sending_bitrate,
  receiving_bitrate,
  available_outgoing_bitrate,
  packet_loss_rate,
  rtt_ms,
  jitter_ms,
  fps,
  frames_dropped_delta,
  freeze_count_delta,
  width,
  height,
  current_quality_level,
  qoe_score
]
```

归一化：

- bitrate 除以 2 Mbps 或使用 log 变换
- RTT/jitter 除以固定阈值
- loss rate 保持 0-1
- 分辨率转成像素数或档位

#### 7.7.3 模型选择

| 模型 | 用途 | 实现难度 | 推荐 |
|---|---|---:|---|
| 规则模型 | baseline，可解释 | 低 | 必做 |
| MLP/DNN | 用窗口统计特征做预测 | 低 | 必做 |
| LSTM/GRU | 处理时序变化 | 中 | 推荐 |
| Transformer Encoder | 体现 Transformer 赋能，展示效果好 | 中 | 推荐作为最终 AI 亮点 |
| GNN | 更适合多节点拓扑/SFU，不适合单路 P2P | 高 | 不建议主线 |
| LLM | 适合生成诊断解释，不适合实时控制 | 中 | 可选增强 |

最终推荐：

1. MLP 作为简单 AI baseline。
2. Transformer Encoder 作为主要 AI 模型。
3. LLM 只做“实验结果解释助手”可选项。

#### 7.7.4 Transformer 简化结构

```text
Input: [batch, seq_len=10, feature_dim=13]
  -> Linear embedding
  -> Positional encoding
  -> 2-layer Transformer Encoder
  -> Mean pooling / last token
  -> MLP head
  -> qoe_pred / state_class
```

损失函数：

- QoE 回归：MSE 或 MAE
- 状态分类：CrossEntropy

训练数据来源：

- 不同网络扰动场景下采集的 WebRTC stats
- 每个实验 2-5 分钟
- 采样间隔 1 秒
- 至少 10-20 组实验

#### 7.7.5 AI 控制器接入方式

AI 不直接替代规则控制器，而是增强它：

```text
规则控制器：根据当前状态做保守决策
AI 预测器：预测未来 QoE 是否下降

如果 AI 预测未来 QoE 明显下降：
    提前降档
如果 AI 预测未来 QoE 稳定且规则指标良好：
    允许升档
否则：
    保持规则策略
```

这样更稳定，也更容易解释。

### 7.8 LLM 可选诊断助手

LLM 不建议作为核心控制算法，但可以作为展示增强：

输入：

- 最近一次实验的指标摘要
- QoE 曲线变化
- 控制动作时间线
- 网络扰动配置

输出：

- 网络质量诊断
- 自适应策略效果解释
- 实验结论摘要

如果没有外部 API，也可以先做模板化解释：

```text
在 60-90 秒区间，丢包率从 0.5% 升至 6.8%，RTT 上升到 320ms，
系统将质量档位从 L4 降至 L2。降档后 dropped frames 明显下降，
QoE 从 47 恢复到 68，说明自适应策略降低了卡顿风险。
```

报告里可以称为“诊断解释模块”，不必强行说成真正大模型。

## 8. 数据库设计

使用 SQLite 即可。

### 8.1 表结构

```text
sessions
  id
  room_id
  started_at
  ended_at
  mode
  notes

peers
  id
  session_id
  role
  browser
  os
  joined_at

stats_samples
  id
  session_id
  peer_id
  timestamp
  direction
  raw_json
  sending_bitrate
  receiving_bitrate
  packet_loss_rate
  rtt_ms
  jitter_ms
  fps
  width
  height
  frames_dropped
  freeze_count
  qoe_score

control_actions
  id
  session_id
  timestamp
  controller_type
  from_level
  to_level
  max_bitrate
  max_framerate
  scale_resolution_down_by
  reason

experiments
  id
  session_id
  scenario_name
  impairment_config
  controller_type
  started_at
  ended_at

model_runs
  id
  model_name
  train_started_at
  metrics_json
  artifact_path
```

### 8.2 为什么保存 raw_json

WebRTC stats 在不同浏览器中字段略有差异。保存原始 JSON 有两个好处：

- 后期可以重新计算派生指标。
- 报告中可以说明我们保留了原始观测数据，实验可追溯。

## 9. 前端页面设计

### 9.1 页面结构

| 页面 | 功能 |
|---|---|
| `/` | 实验控制台，创建房间、选择媒体源、选择控制策略。 |
| `/room/:id` | WebRTC 视频传输页面，展示本地和远端视频。 |
| `/dashboard/:sessionId` | 实时指标 Dashboard。 |
| `/experiments` | 实验配置和结果列表。 |
| `/models` | AI 模型训练、评估、预测结果。 |
| `/reports/:sessionId` | 实验报告预览和导出。 |

### 9.2 Dashboard 内容

建议包含：

- 当前连接状态
- 当前质量档位
- 当前 QoE 分数
- RTT 曲线
- jitter 曲线
- packet loss 曲线
- sending/receiving bitrate 曲线
- FPS 曲线
- dropped frames 曲线
- 控制动作时间线
- AI 预测 QoE 曲线
- 网络扰动事件标记

### 9.3 展示风格

做成实验平台，不做营销页。第一屏应该直接是控制台：

- 左侧：视频预览和房间状态
- 中间：实时图表
- 右侧：控制策略、网络场景、实验记录

这样更像课程项目和研究原型。

## 10. 后端 API 设计

### 10.1 WebSocket

```text
GET /ws/signaling/{room_id}/{peer_id}
```

用于 offer/answer/ICE/control 消息转发。

### 10.2 Stats API

```text
POST /api/sessions
GET  /api/sessions/{id}
POST /api/sessions/{id}/stats
GET  /api/sessions/{id}/stats
GET  /api/sessions/{id}/summary
```

### 10.3 Experiment API

```text
POST /api/experiments
GET  /api/experiments
GET  /api/experiments/{id}
POST /api/experiments/{id}/events
```

### 10.4 Model API

```text
POST /api/models/train
GET  /api/models
GET  /api/models/{id}/metrics
POST /api/models/predict
```

### 10.5 Report API

```text
POST /api/reports/{session_id}/export
GET  /api/reports/{session_id}
```

## 11. 网络扰动实验方案

本项目测试分两类：**开发测试**和**实验测试**。

开发测试优先在 Windows 本机完成：

```text
Windows 本机：
  后端 FastAPI
  前端 Vite
  Chrome 窗口 A：发送端
  Chrome 窗口 B：接收端
  视频源：Canvas 合成视频或本地视频文件
```

这样可以先排除局域网、防火墙、HTTPS、Mac 浏览器差异等干扰，快速验证核心功能。

实验测试再扩展到两台真实设备：

```text
Windows：
  后端 + 前端 + 一个浏览器客户端

Mac：
  另一个浏览器客户端

网络：
  同一 Wi-Fi 或同一局域网
```

跨设备测试用于最终报告和录屏，会更接近真实 WebRTC 应用环境。

### 11.1 实验场景

| 场景 | 参数 | 目的 |
|---|---|---|
| Normal | 无扰动 | 获取基准表现。 |
| Mild Delay | RTT 增加 80-120ms | 模拟普通跨省/移动网络。 |
| High Delay | RTT 增加 250-400ms | 模拟远距离或拥塞网络。 |
| Random Loss | 丢包 2%-5% | 观察 WebRTC 抗丢包能力。 |
| Burst Loss | 突发丢包 5-10 秒 | 观察卡顿和恢复速度。 |
| Bandwidth Drop | 带宽从 2Mbps 降到 600kbps | 检验码率自适应。 |
| Jitter | delay 100ms ± 50ms | 检验 jitter 对视频稳定性的影响。 |
| Mixed | delay + loss + bandwidth | 模拟真实弱网。 |

### 11.2 Windows 简化方案：clumsy

clumsy 适合 Windows 本机快速实验，支持延迟、丢包、重复、乱序等。

优点：

- Windows 可用
- 交互式
- 不需要改代码
- 适合录屏演示

不足：

- 实验参数的自动化和可复现性不如 `tc netem`
- 过滤规则需要调试，避免影响无关流量

推荐用法：

1. 先在 Windows 本机双浏览器跑通视频。
2. 打开 clumsy，逐步加入 delay/loss/jitter。
3. 观察 Dashboard 中 RTT、jitter、packet loss、bitrate、FPS、QoE 是否同步变化。
4. 对 Default、Fixed、Rule-QoE、AI-Predictive 分别录制实验数据。

如果 clumsy 对本机 loopback 流量影响不明显，可以改用 Windows + Mac 跨设备测试，或后续使用 TURN relay 方案。

### 11.3 标准方案：coturn + tc netem

为了让网络扰动更可控，可以强制 WebRTC 走 TURN：

```ts
iceTransportPolicy: "relay"
```

然后在 TURN 服务器所在 Linux/WSL/Docker 环境中使用 `tc netem`：

```bash
sudo tc qdisc add dev eth0 root netem delay 100ms 20ms loss 2%
sudo tc qdisc change dev eth0 root netem rate 800kbit delay 120ms loss 3%
sudo tc qdisc del dev eth0 root
```

这种方式更适合写进报告，因为它是网络层扰动，实验解释更清晰。

### 11.4 兜底方案：trace 回放

如果网络扰动工具调试不顺，可以做 trace 回放：

- 预设若干网络状态序列
- Dashboard 和控制器读取 trace
- 真实 WebRTC 连接继续运行
- 控制器按 trace 模拟网络退化并调整发送参数

这不能完全替代真实网络实验，但可以保证录屏和 AI 训练流程可展示。

### 11.5 跨设备测试注意事项

Windows + Mac 跨设备测试时需要注意：

| 问题 | 处理方式 |
|---|---|
| 防火墙拦截后端端口 | Windows 放行 FastAPI 和 Vite 对应端口。 |
| Mac 访问 Windows 服务 | 使用 Windows 局域网 IP，例如 `http://192.168.x.x:5173`。 |
| 摄像头权限 | 初期不依赖摄像头；如使用摄像头，优先在 Mac 本机页面使用 `localhost` 或后期配置 HTTPS。 |
| HTTPS 安全上下文 | Canvas/本地视频不受摄像头权限影响；摄像头访问跨设备页面时可能需要 HTTPS。 |
| ICE 连接失败 | 先在同一局域网用 host candidate；失败时加入 STUN，最后再使用 coturn。 |

## 12. 对比实验设计

### 12.1 分层测试方法

项目测试建议按 5 层推进：

| 层级 | 测试目标 | 测试内容 |
|---|---|---|
| 第 1 层：基础连通 | WebRTC 能否建立连接 | Windows 本机双浏览器，offer/answer、ICE candidate、视频播放、DataChannel。 |
| 第 2 层：指标采集 | Dashboard 数据是否可信 | 每秒 `getStats()`，计算 RTT、jitter、码率、FPS、丢包、QoE，并写入数据库。 |
| 第 3 层：弱网感知 | 网络变化能否被系统观察到 | 用 clumsy 或跨设备网络扰动制造 delay/loss/jitter，观察指标变化。 |
| 第 4 层：自适应控制 | 控制器是否真的改善表现 | 对比 Default、Fixed、Rule-QoE 策略下的 QoE、卡顿和恢复时间。 |
| 第 5 层：AI 增强 | AI 预测是否有增益 | 用历史数据训练模型，比较 Rule-QoE 与 AI-Predictive。 |

本地 Windows 阶段完成前 4 层的主体功能；Windows + Mac 阶段补充真实跨设备数据；AI 阶段依赖前面采集的数据。

### 12.2 控制策略对比

| 策略 | 说明 |
|---|---|
| Default | 浏览器默认 WebRTC 拥塞控制，不做额外干预。 |
| Fixed-L3 | 固定 480p/24fps/1000kbps。 |
| Rule-QoE | 自己设计的规则型 QoE 自适应策略。 |
| AI-Predictive | AI 预测增强自适应策略。 |

### 12.3 指标

| 指标 | 意义 |
|---|---|
| 平均 QoE | 总体质量。 |
| P10 QoE | 低质量尾部表现。 |
| Poor time ratio | QoE < 50 的时间占比。 |
| 平均 RTT/jitter/loss | 网络状态。 |
| 平均 bitrate | 画质能力。 |
| FPS 稳定性 | 流畅度。 |
| dropped frame ratio | 卡顿。 |
| recovery time | 网络变差或恢复后的响应速度。 |
| quality switches | 档位切换次数，衡量策略稳定性。 |

### 12.4 预期结论

报告中可以期待这样的结论：

- 默认 WebRTC 能自动估计带宽，但应用层无法直接表达“QoE 目标”。
- 固定码率在弱网下容易产生卡顿和丢包。
- 规则型 QoE 策略可以降低低质量时长，但可能保守。
- AI 预测策略在突发网络变化前后能更早降档或更平滑恢复，提高 P10 QoE 和 recovery time。

注意：不要承诺 AI 一定全面超过规则策略。更真实的说法是：

> AI 预测策略在部分动态网络场景下能够提前发现质量下降趋势，减少 QoE 低谷持续时间；在稳定网络下，规则策略和 AI 策略差异不明显。

这个结论更可信。

## 13. 项目目录建议

```text
webrtc-qoe-lab/
  backend/
    app/
      main.py
      config.py
      signaling.py
      stats_api.py
      experiments.py
      qoe.py
      controller.py
      ai/
        dataset.py
        features.py
        train_mlp.py
        train_transformer.py
        inference.py
        models.py
      reports.py
      database.py
      schemas.py
    tests/
      test_qoe.py
      test_controller.py
      test_features.py
  frontend/
    src/
      main.tsx
      App.tsx
      api/
      webrtc/
        PeerConnectionManager.ts
        SignalingClient.ts
        StatsCollector.ts
        AdaptiveController.ts
        MediaSourceManager.ts
      components/
        VideoPanel.tsx
        MetricChart.tsx
        QualityGauge.tsx
        ExperimentTimeline.tsx
      pages/
        ConsolePage.tsx
        RoomPage.tsx
        DashboardPage.tsx
        ExperimentsPage.tsx
        ModelsPage.tsx
        ReportPage.tsx
  scripts/
    run_experiment.py
    export_dataset.py
    train_model.py
    apply_netem.sh
    clear_netem.sh
  data/
    traces/
    experiments/
    models/
    reports/
  docs/
    run.md
    experiment_design.md
    report_outline.md
  README.md
```

## 14. 开发阶段计划

### 第 1 周：WebRTC 基础平台

目标：

- 搭建前后端项目
- 实现 WebSocket 信令
- 在 Windows 本机跑通双浏览器视频传输
- 支持 Canvas 合成视频和本地视频文件
- 摄像头作为可选项，暂不作为前置条件
- 基础房间页面

产出：

- Windows 本机可运行的视频传输 Demo
- README 运行说明
- 初始协议流程图

### 第 2 周：质量感知与 Dashboard

目标：

- 实现 `getStats()` 采集
- 计算派生指标
- 入库保存 stats
- 实现实时 Dashboard
- 实现 QoE 评分

产出：

- 实时指标曲线
- QoE 仪表盘
- 实验数据 CSV/JSON
- stats 解析和 QoE 单元测试

### 第 3 周：自适应控制与实验框架

目标：

- 实现质量档位
- 实现 `setParameters()` 控制码率/帧率/分辨率
- 实现规则型控制器
- 接入 Windows clumsy 弱网实验
- 扩展 Windows + Mac 跨设备测试
- 实现策略对比实验

产出：

- Default、Fixed、Rule-QoE 三种策略对比
- 多组网络扰动实验数据
- 控制动作时间线
- 跨设备测试截图或录屏

### 第 4 周：AI 增强、报告导出与整理

目标：

- 构建训练数据集
- 训练 MLP 和 Transformer/LSTM 模型
- 接入 AI 预测 API
- 实现 AI-Predictive 策略
- 自动导出 Markdown/HTML 实验报告
- 完成录屏和最终报告

产出：

- AI 模型训练结果
- Rule vs AI 对比图
- 可导出的实验报告
- 完整附件：源码、数据、录屏、运行说明

## 15. 创新点设计

报告中可以写 4 个主要创新点：

### 创新点 1：基于 WebRTC 原生 stats 的实时 QoE 感知

不是只展示浏览器视频，而是系统性采集 RTT、jitter、丢包、码率、帧率、卡顿等指标，并构建 QoE proxy 分数。

### 创新点 2：面向低时延视频的多维自适应控制

不是单纯调码率，而是联合考虑：

- bitrate
- frame rate
- resolution
- quality level switching

这与 Mamba 的多维 ABR 思路一致，但实现为课程项目可控版本。

### 创新点 3：预测增强的自适应策略

利用最近一段时间的指标序列预测未来 QoE，让系统提前降档或延迟升档，降低突发弱网造成的卡顿。

### 创新点 4：可复现实验和自动报告

系统支持网络扰动场景配置、实验数据保存、对比图表生成和报告导出，避免只做一次不可复现演示。

## 16. 报告结构建议

最终报告可以按这个结构写：

1. 引言  
   WebRTC 实时视频的应用背景，弱网下 QoE 问题，自适应优化意义。

2. WebRTC 协议与关键机制  
   ICE、STUN/TURN、SDP、DTLS、SRTP、RTP/RTCP、DataChannel、拥塞控制。

3. 相关工作调研  
   WebRTC Samples、ObserveRTC、Peermetrics、webrtc-benchmark、Mamba、VCAML 等。

4. 系统总体设计  
   架构图、数据流、模块划分。

5. 质量感知方法  
   stats 采集、派生指标、QoE proxy 公式。

6. 自适应控制方法  
   质量档位、规则控制器、控制动作、防抖机制。

7. AI 预测增强方法  
   数据集构建、特征、模型结构、训练与推理。

8. 功能实现  
   前端、后端、数据库、WebRTC 模块、实验模块。

9. 实验设计  
   网络场景、对比策略、评价指标。

10. 实验结果与分析  
   图表、策略对比、AI 效果分析、失败案例。

11. 不足与改进  
   QoE proxy 与主观体验差异、浏览器兼容性、网络扰动真实性、AI 数据量限制。

12. 心得体会与建议  
   按老师要求写个人化内容，不写空泛套话。

## 17. 成熟代码复用与开发边界

本项目允许并且应该充分参考成熟 WebRTC 生态。报告里建议专门写一节：

> **已有框架使用说明与本人开发工作边界**

可以这样写：

| 已有组件 | 用途 | 本项目自主实现 |
|---|---|---|
| 浏览器 WebRTC API | 建立底层实时音视频连接 | 信令服务、房间管理、stats 采集、QoE 计算、自适应控制、实验平台 |
| WebRTC Samples | 学习并复用基础 API 写法 | 将连接流程、媒体源、指标采集整合进自己的实验平台 |
| ECharts | 图表渲染 | 指标体系、数据处理、Dashboard 页面 |
| aiortc/Pion/LiveKit/mediasoup | 参考成熟实现和架构，必要时复用局部代码或作为扩展底座 | 本项目重点放在 QoE、控制器、AI 预测和实验系统 |
| clumsy/tc netem | 网络扰动工具 | 自己设计实验场景、采集结果、分析策略效果 |
| PyTorch/scikit-learn | AI 模型训练 | 自己构建数据集、特征、模型训练和策略接入 |

核心表述：

> 本项目基于 WebRTC 标准 API 和成熟开源生态进行工程实现，复用成熟组件完成底层通信、图表展示、弱网模拟和 AI 训练；主要开发工作集中在实验平台集成、质量感知、QoE 评分、自适应控制、AI 预测、可视化和报告生成。

## 18. 风险与兜底方案

| 风险 | 影响 | 兜底方案 |
|---|---|---|
| WebRTC 双端连接调试花时间 | 初期进展慢 | 先只做同机双标签页，STUN/TURN 后加。 |
| Windows 台式机没有摄像头 | 不能直接做真人摄像头演示 | 使用 Canvas 合成视频和本地视频文件；后期可用 Mac 摄像头补充展示。 |
| Windows 网络扰动不稳定 | 实验数据不好看 | 使用 clumsy；再不行用 trace 回放保证演示。 |
| `setParameters()` 浏览器支持差异 | 部分控制动作无效 | 主控制先用 `maxBitrate`，其他参数作为增强。 |
| AI 数据量不足 | 模型效果一般 | 先做规则策略，AI 只做预测辅助；报告诚实分析。 |
| AI 策略不一定优于规则策略 | 结果尴尬 | 改成“AI 在动态弱网场景减少 QoE 低谷时长”，不追求全场景胜出。 |
| 真实视频质量难量化 | QoE 说服力不足 | 使用 stats-based QoE proxy，并说明其适用范围。 |

## 19. 最小可交付版本与增强版本

### 19.1 最小可交付版本

必须完成：

- WebRTC 视频传输
- WebSocket 信令
- Canvas 合成视频或本地视频文件推流
- `getStats()` 指标采集
- 实时 Dashboard
- QoE 评分
- 规则型自适应控制
- 至少 3 组网络扰动实验
- 实验结果图表
- 运行说明和录屏

这个版本已经能满足大作业要求。

### 19.2 高分增强版本

尽量完成：

- AI 预测模型
- AI 策略 vs 规则策略对比
- 自动报告导出
- coturn + netem 标准化弱网实验
- Windows + Mac 跨设备测试录屏
- Mac 摄像头或真实视频源演示
- WebRTC 协议流程可视化
- LLM/模板化诊断解释模块

## 20. 最终建议

这个项目完全可以做。最佳策略是：

1. **先不要被 AI 绑架。**
2. 先把 WebRTC 平台、stats、QoE、规则控制器做扎实。
3. 再基于自己采集的数据加 AI 预测。
4. 报告中把 AI 写成“预测增强的自适应控制”，不要写成空泛的“LLM 赋能一切”。

最终项目会呈现为：

> 一个可运行的 WebRTC 实时视频实验平台，能够在弱网环境下实时感知连接质量，基于 QoE 分数进行码率/帧率/分辨率自适应调整，并利用时序预测模型提前识别网络质量下降趋势，从而改善实时视频传输体验。

这条路线代码体量足、创新点自然、展示效果强，也符合老师“允许基于已有框架二次开发，但必须说明自己的开发工作”的要求。

## 21. 参考链接

- aiortc documentation: <https://aiortc.readthedocs.io/en/stable/index.html>
- Pion WebRTC: <https://github.com/pion/webrtc>
- WebRTC Samples: <https://webrtc.github.io/samples/>
- MDN WebRTC Protocols: <https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols.>
- MDN `getStats()`: <https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/getStats>
- W3C WebRTC Statistics API: <https://www.w3.org/TR/webrtc-stats/>
- MDN `RTCRtpSender.setParameters()`: <https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpParameters/>
- LiveKit: <https://github.com/livekit/livekit>
- mediasoup overview: <https://mediasoup.org/documentation/overview/>
- Janus WebRTC Server: <https://janus.conf.meetecho.com/docs>
- Jitsi Meet: <https://github.com/jitsi/jitsi-meet>
- coturn: <https://github.com/coturn/coturn>
- ObserveRTC: <https://observertc.org/>
- Peermetrics: <https://github.com/peermetrics/peermetrics>
- rtcStats: <https://www.rtcstats.com/>
- webrtc-benchmark: <https://github.com/codeurjc/webrtc-benchmark>
- elastest-webrtc-qoe-meter: <https://github.com/elastest/elastest-webrtc-qoe-meter>
- VCAML: <https://github.com/noise-lab/vcaml>
- Mamba paper: <https://arxiv.org/abs/2308.03643>
- Linux tc-netem manual: <https://www.man7.org/linux/man-pages/man8/netem.8.html>
- clumsy for Windows: <https://github.com/jagt/clumsy>
- Microsoft Edge throttling docs: <https://learn.microsoft.com/en-us/microsoft-edge/devtools/settings/throttling>
