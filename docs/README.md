# WebRTC QoE Lab

AI 赋能的 WebRTC 实时视频传输质量感知与自适应优化平台。

当前已完成基础平台、规则自适应控制和实验数据对比雏形：

- WebRTC 实时视频传输
- Canvas / 本地视频文件作为视频源
- WebSocket 信令
- `getStats()` 指标采集
- QoE 评分
- 实时 Dashboard
- 指标入库和摘要 API
- 质量档位
- Rule-QoE 规则型自适应控制器
- 弱网指标模拟
- 控制动作入库
- 实验摘要、最近实验列表和多 session 对比
- CSV / Markdown 导出
- clumsy 真实弱网实验自动化脚本
- 60 秒 clumsy 弱网矩阵实验数据
- LiveKit SFU 云服务器传输模式
- ObserveRTC 高级监控增强
- AI-QoE 场景识别与质量预测控制器

## 本地运行

### 后端

```powershell
python -m pip install -r backend/requirements.txt
$env:LIVEKIT_URL='ws://<YOUR_LIVEKIT_HOST>:7880'
$env:LIVEKIT_API_KEY='devkey'
$env:LIVEKIT_API_SECRET='<YOUR_LIVEKIT_API_SECRET>'
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000 --app-dir backend
```

### 前端

```powershell
npm install
npm run dev
```

打开 `http://localhost:5173`。

推荐先在 Windows 本机打开两个浏览器窗口：一个作为发送端，一个作为接收端。

## 测试

```powershell
$env:PYTHONPATH='backend'
python -m pytest -p no:cacheprovider backend/tests
npm.cmd test
npm.cmd run build
npm.cmd run e2e:local
```

`npm.cmd run e2e:local` 会用本机 Chrome 打开两个独立页面，自动验证发送端 Canvas 视频、接收端远端视频流、QoE 指标、后端指标入库，以及发送端/接收端是否写入同一个 session。

验证规则型自适应控制器：

```powershell
$env:E2E_RULE='1'
npm.cmd run e2e:local
```

该模式会启用 `Rule-QoE` 和 `mixed` 弱网指标模拟，并验证控制器产生质量档位调整动作。

验证 AI-QoE 控制器：

```powershell
$env:E2E_AI='1'
npm.cmd run e2e:local
```

该模式会启用 `AI-QoE` 和 `mixed` 弱网指标模拟，并验证 AI 控制动作写入后端。

重放真实 clumsy 数据，对比 Rule-QoE 与 AI-QoE 决策：

```powershell
npm.cmd run ai:replay
```

验证 ObserveRTC 高级监控：

```powershell
$env:E2E_OBSERVERTC='1'
npm.cmd run e2e:local
```

该模式会把 P2P `RTCPeerConnection` 接入 ObserveRTC，自动确认页面生成 `ObserveRTC sample`。

验证 LiveKit SFU 云端传输：

```powershell
npm.cmd run e2e:livekit
```

该模式会打开两个浏览器页面，一个发布 Canvas 视频到 LiveKit SFU，一个从 SFU 订阅远端视频，并验证 stats 入库。

运行 P2P vs LiveKit SFU 性能对比：

```powershell
$env:PERF_SECONDS='30'
npm.cmd run perf:transport
```

运行 LiveKit 一发多收扩展性测试：

```powershell
$env:FANOUT_RECEIVERS='3'
$env:FANOUT_SECONDS='30'
npm.cmd run perf:fanout
```

实验对比和导出在页面底部的“实验数据采集与对比”面板中完成。真实弱网实验时，建议每跑一组策略都点击“新建会话”，两个浏览器窗口会同步当前 session，然后在列表中勾选 Default / Fixed L3 / Rule-QoE 三组 session 进行对比。

## clumsy 真实弱网实验

已提供自动化脚本：

```powershell
$env:CLUMSY_PROFILES='baseline,delay-200,loss-5,mixed'
$env:EXPERIMENT_STRATEGIES='default,fixed-l3,rule-qoe'
$env:EXPERIMENT_SECONDS='60'
npm.cmd run experiment:clumsy
```

运行真实 clumsy profile 需要管理员 PowerShell。最近一次 60 秒矩阵实验输出位于 `experiments/clumsy-runs/20260510-105812/`，详细说明见 [实验数据说明.md](实验数据说明.md)。

## 文档索引

手写项目文档已统一整理到 `docs/`。`experiments/` 目录下的 `summary.md` 和 `*-report.md` 是自动生成的实验数据报告，仍随对应 CSV/JSON 数据保留在实验输出目录中。

- [项目进度与测试记录.md](项目进度与测试记录.md)
- [WebRTC实时视频传输质量感知与自适应优化平台实现方案.md](WebRTC实时视频传输质量感知与自适应优化平台实现方案.md)
- [技术参考与复用说明.md](技术参考与复用说明.md)
- [成熟项目复用与产品化升级方案.md](成熟项目复用与产品化升级方案.md)
- [阿里云LiveKit_SFU部署配置.md](阿里云LiveKit_SFU部署配置.md)
- [实验数据说明.md](实验数据说明.md)

## LiveKit SFU 模式

页面“传输模式”下拉框支持：

- `P2P Lab`：当前自研 WebSocket 信令 + RTCPeerConnection
- `LiveKit SFU`：连接云端 LiveKit server，走 SFU 媒体转发

后端会通过 `/api/livekit/token` 生成短期 token。不要把 `LIVEKIT_API_SECRET` 写入前端代码或文档，按 [.env.example](</C:/Users/yangz/Desktop/Internet_technology/.env.example>) 配置环境变量即可。

## 当前开发服务

开发服务默认端口：

- 前端：`http://localhost:5173`
- 后端：`http://localhost:8000`

如果要用 Mac 访问 Windows 上的前端，把 `localhost` 换成 Windows 的局域网 IP。
