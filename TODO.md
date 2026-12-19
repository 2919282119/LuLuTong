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

- [x] `npm run build` 通过；逻辑断言 27 项全部通过（`npm test`）
- [x] 语音 Agent 改阿里云 decision model 两段式（任务分类 → 枚举槽位；choice 只能选数据库枚举 key）：报障/陪行/规划路线/查询四类任务 + 路线卡片（可跳路线页预填起终点）+ 规则兜底 ✅（接口 6/6 用例 + 浏览器全流程 + 服务故障降级均实测）
- [x] DeepSeek 语音纠错层：语音输入先按数据库词表纠正 ASR 同音错字再走 decision（气泡显示纠错结果）；文本输入仅在结果可疑时纠错重跑；DeepSeek 挂掉静默跳过 ✅（模拟 ASR 错字「图书管/学生工寓/一交」全链路实测）
- [x] 多角色界面：顶栏身份切换（残障人士=全部功能 / 志愿者=报障+接任务 / 维修管理员=查看和更新报障状态），按角色过滤 Tab 与操作权限 ✅（ui-check 走查含三种角色的 Tab 过滤与权限断言）
- [x] 无障碍点位数据迁移到高新校区（5 栋楼带楼层 + 16 个模拟点位 + 新连通图/路线/语音别名）；维修管理员可录入新无障碍点位（进入报障下拉与语音决策枚举）✅（27 项断言 + build + ui-check 含录入点位步骤）
- [x] 管理员点位录入改为 GaoxinMap 地图点击标注：选楼宇→选楼层→在地图上选点（lat/lng 落点标记）→确认录入，楼层图上显示已有点位标记 ✅（ui-check 实测标记出现）
- [x] 地图外地点报障：说「我在信日大楼B区的无障碍卫生间坏了…」→ 生成「信日大楼B区 · 无障碍卫生间（地图外）」工单（LLM 与规则兜底双路径验证 ✅）
- [x] 语音识别结果回填输入框（修改后点发送才解析，不直接发布）；确认卡片字段可编辑（工单：问题描述/地图外地点；陪行：起点/目的地/时间）✅ 浏览器实测（模拟 ASR + 真实解析）
- [x] 报障工单支持网页相机拍照（getUserMedia 预览 + 截帧；失败/无权限提示并回退选择图片）✅ fake camera 与无摄像头两种环境均实测
- [x] Playwright 驱动本机 Edge 无头走查 11 步通过（`node scripts/ui-check.mjs`，截图在 `.verify/`）：语音报障 → 确认建单 → 查询 → 陪行 → 地图 → 后勤推进 → 路线绕行 → 接单
- [x] 在 `.env` 填 DeepSeek key 后验证「AI 理解」路径 ✅（4 个用例全对：标准报障 / 口语化报障 / 口语化陪行「找人带我从小食堂去图书馆」/ 查询进度）
- [ ] 真人麦克风录音验证（点击首页麦克风说话 → SenseVoice 识别 → 自动解析）
