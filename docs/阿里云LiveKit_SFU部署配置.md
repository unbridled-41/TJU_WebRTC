# 阿里云 LiveKit SFU 部署配置

最后更新：2026-05-10

本文档用于把闲置阿里云 ECS 配置为 WebRTC QoE Lab 的 LiveKit SFU 服务器。

## 1. 是否适合你的服务器

你的服务器配置：

- 2 核 CPU
- 2 GB RAM
- 10 Mbps 公网带宽

结论：

- 可以跑 LiveKit SFU 实验版。
- 适合 2-4 人小房间、P2P vs SFU 对比、课程展示。
- 不适合大规模生产会议、多人 1080p、录制、转码、HLS、AI Agent 同机运行。

建议实验码率：

| 场景 | 建议规模 |
|---|---|
| 720p | 1 发送 + 2-3 接收 |
| 480p | 1 发送 + 4-5 接收 |
| 360p | 1 发送 + 6-8 接收 |

你的课程项目主要是小规模实验，所以够用。

## 2. 安全组端口

你截图里已经放行了关键端口：

| 协议 | 端口 | 用途 |
|---|---:|---|
| TCP | 7880 | LiveKit API / WebSocket |
| TCP | 7881 | WebRTC TCP fallback |
| UDP | 7882 | WebRTC UDP mux |

继续保留即可。

建议额外注意：

- SSH 22 端口最好只允许你的家庭/学校公网 IP，不建议长期对 `0.0.0.0/0` 开放。
- 如果之后使用域名和 HTTPS，再开放 80/443。

## 3. 上传配置文件

本项目已经生成两个模板文件：

- [deploy/livekit/livekit.yaml.example](</C:/Users/yangz/Desktop/Internet_technology/deploy/livekit/livekit.yaml.example>)
- [deploy/livekit/docker-compose.yml](</C:/Users/yangz/Desktop/Internet_technology/deploy/livekit/docker-compose.yml>)

在云服务器上创建目录：

```bash
mkdir -p ~/livekit-sfu
cd ~/livekit-sfu
```

把本地这两个文件传到云服务器的 `~/livekit-sfu/`。

如果你使用 Windows PowerShell，可以用：

```powershell
scp C:\Users\yangz\Desktop\Internet_technology\deploy\livekit\livekit.yaml.example root@<YOUR_ALIYUN_PUBLIC_IP>:/root/livekit-sfu/livekit.yaml
scp C:\Users\yangz\Desktop\Internet_technology\deploy\livekit\docker-compose.yml root@<YOUR_ALIYUN_PUBLIC_IP>:/root/livekit-sfu/docker-compose.yml
```

如果你的登录用户不是 `root`，把命令里的 `root` 换成实际用户名。

## 4. 修改 livekit.yaml

在云服务器上编辑：

```bash
cd ~/livekit-sfu
nano livekit.yaml
```

至少修改：

```yaml
keys:
  devkey: "<CHANGE_ME_TO_A_LONG_RANDOM_SECRET>"
```

把 secret 换成随机字符串，例如：

```bash
openssl rand -hex 32
```

推荐使用：

```yaml
rtc:
  tcp_port: 7881
  udp_port: 7882
  use_external_ip: true
```

如果后续连接失败，日志里看到 LiveKit 识别错公网 IP，则改成：

```yaml
rtc:
  tcp_port: 7881
  udp_port: 7882
  use_external_ip: false
  node_ip: "<YOUR_ALIYUN_PUBLIC_IP>"
```

注意：`use_external_ip: true` 时，`node_ip` 不生效。要手动指定公网 IP，就必须把 `use_external_ip` 改为 `false`。

## 5. 安装 Docker

如果服务器是 Ubuntu / Debian：

```bash
curl -fsSL https://get.docker.com | bash
systemctl enable docker
systemctl start docker
docker --version
```

如果服务器是 CentOS / Alibaba Cloud Linux：

```bash
curl -fsSL https://get.docker.com | bash
systemctl enable docker
systemctl start docker
docker --version
```

安装 Docker Compose 插件：

```bash
docker compose version
```

如果命令不存在，可以先尝试：

```bash
yum install -y docker-compose-plugin || apt-get update && apt-get install -y docker-compose-plugin
```

## 6. 启动 LiveKit

进入配置目录：

```bash
cd ~/livekit-sfu
```

启动：

```bash
docker compose up -d
```

查看状态：

```bash
docker ps
```

查看日志：

```bash
docker logs -f livekit-sfu
```

看到 LiveKit 正常启动，并监听 `7880`、`7881`、`7882` 即可。

## 7. 云服务器本机验证

在云服务器上执行：

```bash
curl -i http://127.0.0.1:7880
```

只要不是连接失败，说明 LiveKit HTTP 服务在监听。

查看端口：

```bash
ss -lntup | grep -E '7880|7881|7882'
```

应该能看到：

- TCP 7880
- TCP 7881
- UDP 7882

## 8. 本地电脑验证

在你的 Windows 本地 PowerShell 执行：

```powershell
Test-NetConnection <YOUR_ALIYUN_PUBLIC_IP> -Port 7880
Test-NetConnection <YOUR_ALIYUN_PUBLIC_IP> -Port 7881
```

UDP 7882 不能用 `Test-NetConnection` 准确测试，后面用 LiveKit 连接测试。

LiveKit URL：

```text
ws://<YOUR_ALIYUN_PUBLIC_IP>:7880
```

如果以后配置域名和 HTTPS，则变成：

```text
wss://livekit.<YOUR_DOMAIN>
```

## 9. 和本项目对接时需要的环境变量

后续我会给 FastAPI 后端增加 LiveKit token API。届时本地项目需要配置：

```powershell
$env:LIVEKIT_URL='ws://<YOUR_ALIYUN_PUBLIC_IP>:7880'
$env:LIVEKIT_API_KEY='devkey'
$env:LIVEKIT_API_SECRET='<你在 livekit.yaml 中设置的 secret>'
```

前端连接 LiveKit 时不直接保存 secret，只从后端拿 token。

## 10. 常见问题

### 10.1 浏览器一直等待媒体

优先检查：

```bash
docker logs -f livekit-sfu
```

然后确认安全组：

- TCP 7880 已开放
- TCP 7881 已开放
- UDP 7882 已开放

### 10.2 TCP 能通，但视频不通

通常是 UDP 不通或公网 IP 识别错误。

处理：

1. 确认阿里云安全组 UDP 7882 已放行。
2. 确认服务器系统防火墙没有拦截。
3. 将 `use_external_ip` 改为 `false`，并设置 `node_ip` 为阿里云公网 IP。

### 10.3 Docker 容器运行了但外部访问失败

确认 `docker-compose.yml` 使用：

```yaml
network_mode: host
```

LiveKit 这类 WebRTC 服务建议在 Linux 云服务器上使用 host network，避免 Docker NAT 导致 ICE candidate 地址错误。

### 10.4 需要 HTTPS 吗

短期实验可以先用：

```text
ws://公网IP:7880
```

但如果你要让 HTTPS 页面连接，浏览器通常要求 WebSocket 也走安全连接：

```text
wss://域名
```

课程演示阶段可以先本地前端通过 HTTP 连接 `ws://公网IP:7880`。  
后续产品化再配置域名、Nginx、TLS。

## 11. 停止和更新

停止：

```bash
cd ~/livekit-sfu
docker compose down
```

更新镜像：

```bash
cd ~/livekit-sfu
docker compose pull
docker compose up -d
```

重启：

```bash
docker restart livekit-sfu
```

## 12. 下一步

完成部署后，把以下信息告诉我即可，不要发密码：

```text
LiveKit URL: ws://<YOUR_ALIYUN_PUBLIC_IP>:7880
API Key: devkey
API Secret: <不要写入文档或前端代码>
```

然后我会继续改本项目：

1. 后端新增 `/api/livekit/token`
2. 前端新增 `LiveKit SFU` 模式
3. Canvas 视频源发布到 LiveKit
4. Dashboard 继续采集 QoE 指标
5. 做 P2P vs SFU 对比实验

## 13. 当前接入状态

2026-05-10 已完成本项目对 LiveKit SFU 的基础接入：

- 后端已新增 `/api/livekit/token`
- 前端已新增 `LiveKit SFU` 传输模式
- 已通过云端 SFU E2E 验证

验证命令：

```powershell
npm.cmd run e2e:livekit
```

验证结果：

```text
session 94
sender / receiver stats 均已入库
```

## 14. 参考

- LiveKit ports and firewall: <https://docs.livekit.io/home/self-hosting/ports-firewall/>
- LiveKit deployment: <https://docs.livekit.io/home/self-hosting/deployment/>
- LiveKit config sample: <https://github.com/livekit/livekit/blob/master/config-sample.yaml>
