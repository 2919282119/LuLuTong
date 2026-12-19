# TODO

> 目标：1-2 小时内交付可现场演示的「无碍校园」闭环原型。每步完成后勾选并做对应验证。

## 1. 脚手架与基础

- [x] `package.json`（vue 3 + vite）、`vite.config.js`（proxy：`/api/llm` → DeepSeek 注入 key；`/api/asr` → `127.0.0.1:8765`）
- [x] `index.html`、`src/main.js`、`src/App.vue`（5 Tab 布局）、`src/style.css`（温暖人文风：米白底 #FAF6F0 / 陶土橙主色 / 大圆角 / 大字号）
- [x] `.env.example`（`DEEPSEEK_API_KEY=`）、`启动.bat`
- 验证：`npm install && npm run build` 通过 ✅（456ms）

## 2. 数据层

- [x] `src/data/seed.js`：USTC 东区 8 栋楼（基于 map.ustc.edu.cn 真实 POI 楼名与相对坐标整理）+ 12 个设施点位（坡道/无障碍电梯/卫生间/低位窗口）+ 11 条连通边 + 地标（眼镜湖/黄山路大门）+ 种子工单/陪行
- [x] `src/store.js`：响应式 store + localStorage 读写 + 业务动作（建工单/推进工单/发布陪行/接单/完成，设施状态随工单联动）
- 验证：页面操作后刷新不丢，状态联动 ✅（UI 走查 + 截图确认）

## 3. ASR 本地服务

- [x] `asr_server.py`：Python 标准库 HTTP（8765），启动加载 SenseVoiceSmall 到 cuda:0，`POST /api/asr` 收 WAV 字节返回 `{text}`；剥离 `<|...|>` 特殊标签
- [x] `src/lib/speech.js`：Web Audio 录音 → 16kHz 单声道 WAV 编码 → POST `/api/asr`
- 验证：经 Vite 代理 POST 16k WAV 返回正确中文（0.33s，特殊标签已剥离）✅；浏览器录音需现场点麦克风确认

## 4. 语音 Agent（核心）

- [x] `src/lib/agent.js`：DeepSeek 调用（JSON 输出：intent/location/facility/issue/destination）+ 规则解析兜底
- [x] `src/components/AgentPanel.vue`：大麦克风按钮 + 文本输入 + 示例芯片 + 会话流 + 解析卡片一键执行（建工单/查进度/发陪行）
- 验证：规则解析 node 断言通过 ✅；无 key 时（401 自动降级）「图书馆的无障碍卫生间门锁坏了」全流程通过 ✅；**有 key 的 LLM 路径待填 `.env` 后验证**

## 5. 无障碍地图

- [x] `src/components/CampusMap.vue`：SVG 校园示意图，状态色标（绿=正常/红=故障/橙=占用），点击弹详情卡 + 一键报障，阻断路段红色虚线，支持路线高亮
- 验证：工单流转后点位颜色实时变化 ✅；地图一键报障预填表单 ✅（点击「食堂低位窗口」→ 工单页预选 f6 → 提交成功）

## 6. 报障工单

- [x] `src/components/TicketPanel.vue`：报障表单（点位下拉/描述/照片压缩预览）+ 工单列表 + 状态筛选 + 提交人/后勤角色切换推进状态
- 验证：提交 → 列表出现新工单 → 后勤推进 待处理→维修中 ✅（→已完成→地图恢复由 store 逻辑保证）

## 7. 路线建议

- [x] `src/lib/route.js`：Dijkstra，边被故障/占用设施阻断时绕行；返回绕行原因
- [x] `src/components/RoutePanel.vue`：起终点选择 + 路径高亮 + 绕行原因提示 + 不可达引导陪行
- 验证：node 断言 5 项通过 ✅；页面默认 宿舍区→图书馆 显示绕行「宿舍区入口坡道 故障」✅

## 8. 志愿者陪行

- [x] `src/components/EscortPanel.vue`：发布求助（起点/目的地/时间/备注）+ 列表 + 志愿者接单 / 完成
- 验证：发布 → 接单 → 完成，状态流转正确 ✅（含语音 Agent 发起的 PE1003）

## 9. 收尾验证

- [x] `npm run build` 通过；逻辑断言 18 项全部通过（`npm test`）
- [x] 地图外地点报障：说「我在信日大楼B区的无障碍卫生间坏了…」→ 生成「信日大楼B区 · 无障碍卫生间（地图外）」工单（LLM 与规则兜底双路径验证 ✅）
- [x] Playwright 驱动本机 Edge 无头走查 11 步通过（`node scripts/ui-check.mjs`，截图在 `.verify/`）：语音报障 → 确认建单 → 查询 → 陪行 → 地图 → 后勤推进 → 路线绕行 → 接单
- [x] 在 `.env` 填 DeepSeek key 后验证「AI 理解」路径 ✅（4 个用例全对：标准报障 / 口语化报障 / 口语化陪行「找人带我从小食堂去图书馆」/ 查询进度）
- [ ] 真人麦克风录音验证（点击首页麦克风说话 → SenseVoice 识别 → 自动解析）
