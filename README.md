# 无碍校园 · LuLuTong

中国科学技术大学（USTC）东区校园无障碍服务网站：围绕无障碍设施的**报障 → 维修 → 出行 → 帮扶**闭环，语音 Agent 降低操作门槛。

## 功能

| 模块 | 说明 |
|---|---|
| 语音助手 | 说一句话（本地 SenseVoice 识别）→ DeepSeek 解析意图/地点/设施/问题 → 卡片式一键建工单、查进度、发陪行求助；LLM 不可用时自动降级规则解析 |
| 无障碍地图 | USTC 东区示意地图（真实楼名与相对位置，来自 map.ustc.edu.cn POI）：8 栋楼 + 12 个设施点位（坡道/无障碍电梯/卫生间/低位窗口），状态色标、阻断路段虚线、点击详情 + 一键报障 |
| 报障工单 | 地图选点或表单提交（描述 + 照片），状态流 待处理 → 维修中 → 已完成；提交人 / 后勤视角切换推进；支持地图外地点（文字地点工单） |
| 路线建议 | Dijkstra 避障：途经设施故障/占用时自动绕行并给出原因；不可达时引导陪行 |
| 志愿者陪行 | 发布目的地/时间/备注 → 志愿者接单 → 完成 |

## 技术栈

- 前端：Vite + Vue 3 + 纯 CSS（无后端，localStorage 持久化 + 种子数据）
- 语音识别：本地 SenseVoiceSmall（FunASR，`asr_server.py`，端口 8765）
- 意图理解：DeepSeek API（OpenAI 兼容，经 Vite 代理转发，key 放 `.env`）

## 运行

```bash
npm install
cp .env.example .env   # 填入 DEEPSEEK_API_KEY（不填则走规则解析兜底）
python asr_server.py   # 本地语音识别服务（约 15 秒预热，需 funasr + SenseVoiceSmall 模型）
npm run dev            # http://localhost:5173
```

Windows 下可直接双击 `启动.bat` 一键拉起 ASR 服务 + 前端。

## 验证

```bash
npm test                    # 逻辑断言（规则解析 + 路线），18 项
npm run build               # 构建
node scripts/ui-check.mjs   # Playwright 驱动本机 Edge 无头走查 5 个模块（需 dev server 已启动）
```
