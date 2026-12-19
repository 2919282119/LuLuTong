# 无碍校园 — 校园无障碍服务网站

黑客松项目（总时长 1-2 小时）。围绕无障碍设施**报障 → 维修 → 出行 → 帮扶**闭环，语音 Agent 降低操作门槛。目标是**可现场演示的完整闭环原型**，不是生产系统。

## 已确认的需求边界

五个模块（数据看板已明确砍掉，不要加回来）：

1. **语音 Agent**（核心，首页 C 位）：说一句话 → 提取意图/地点/设施/问题 → 自动执行：建工单、查进度、发陪行求助
2. **无障碍地图**：SVG 手绘示意 USTC 东区（真实楼名与相对位置，来自 map.ustc.edu.cn 的 POI 查询数据），标注坡道 / 无障碍电梯 / 卫生间 / 低位窗口及状态（正常/故障/占用）
3. **报障工单**：地图选点或表单 + 描述 + 照片预览 → 提交；状态流：待处理 → 维修中 → 已完成（可切换「提交人/后勤」角色推进）。**支持示意地图外地点**（如「信日大楼B区」）：生成文字地点工单（facilityId=null + locationText/facilityLabel），不联动地图与路线
4. **路线建议**：选起终点，基于楼宇连通图最短路；途经设施故障/占用时自动绕行并提示原因
5. **志愿者陪行**：发布目的地/时间/备注 → 志愿者接单 → 状态流转（待接单/已接单/已完成）

闭环：语音报障 → 生成工单 → 地图点位变红 → 路线自动绕开 → 后勤改状态 → 地图恢复。

## 技术方案（已确认）

- **前端**：Vite + Vue 3（`<script setup>`）+ 纯 CSS，无路由库，单页 Tab 切换
- **数据**：无后端。`localStorage` 持久化 + 内置种子数据，刷新不丢
- **语音识别**：本地 SenseVoiceSmall（`iic/SenseVoiceSmall`），FunASR 加载
  - 模型路径：`C:/Users/afly/.cache/modelscope/models/iic--SenseVoiceSmall/snapshots/master`
  - 已验证：16GB 显存级 GPU `cuda:0`，加载 ~15s（服务启动时一次性预热），推理 ~0.35s/句
  - 输出带 `<|zh|><|NEUTRAL|><|Speech|><|withitn|>` 特殊标签，必须剥掉
  - 接入：`asr_server.py`（Python 标准库 HTTP，零新依赖，端口 8765）暴露 `POST /api/asr`；前端 Web Audio API 录音 → 16kHz 单声道 WAV → POST → 识别文本
- **意图理解**：DeepSeek API（OpenAI 兼容，`deepseek-chat`），key 放 `.env` 的 `DEEPSEEK_API_KEY`
  - 通过 Vite dev proxy 转发（loadEnv 注入 Authorization，key 不进前端代码）
  - **必须有规则解析兜底**：LLM 无 key/超时/返回异常时，关键词规则解析地点/设施/问题/意图，演示不能翻车
  - 文本输入框与语音走同一条解析链路
- **视觉**：温暖人文风 —— 米白底、陶土橙主色、大圆角卡片、大字号大按钮（契合无障碍主题），界面中文

## 目录结构（规划）

```
asr_server.py          # SenseVoice 本地识别服务 (8765)
启动.bat                # 一键拉起 ASR 服务 + Vite dev server
.env.example           # DEEPSEEK_API_KEY=
vite.config.js         # /api/llm → DeepSeek, /api/asr → 127.0.0.1:8765
src/
  main.js / App.vue / style.css
  store.js             # 响应式 store + localStorage + 全部业务动作
  data/seed.js         # USTC 东区 8 栋楼（图书馆/教学一楼/第二教学楼/第五教学楼/东苑食堂/学生公寓/运动场/校医院）、12 个设施点位、11 条连通边、地标（眼镜湖/黄山路大门）、种子工单/陪行
  lib/agent.js         # DeepSeek 意图解析 + 规则兜底
  lib/speech.js        # 录音 → 16k WAV → /api/asr
  lib/route.js         # Dijkstra 避障路线
  components/          # AgentPanel / CampusMap / TicketPanel / RoutePanel / EscortPanel
```

## 运行与验证

- 前端：`npm run dev`（默认 5173）；构建：`npm run build` 必须通过
- ASR 服务：`python asr_server.py`（启动需 ~15-20s 预热）
- 一键启动：`启动.bat`（同时拉起 ASR 服务 + 前端并打开浏览器）
- 纯逻辑断言：`npm test`（scripts/test-logic.mjs：规则解析 + Dijkstra 路线，共 18 项）
- UI 走查：`node scripts/ui-check.mjs`（playwright-core 驱动本机 Edge 无头，覆盖 5 个模块，截图输出到 `.verify/`）
- 演示链路走查：语音/文本报障 → 工单生成 → 地图变红 → 路线绕行 → 陪行发布/接单 → 后勤推进 → 地图恢复

## 项目约定

- 遵循用户全局编码原则：先思考再写、保持简洁、精准修改、目标驱动（每步有验证）
- 时间预算极紧：不做推测式设计、不引多余依赖、不写用不上的抽象
- 用户为研究生，中文交流；界面文案全中文
- 演示浏览器不限制（SenseVoice 本地方案不依赖 Edge/Chrome 的 Web Speech）
