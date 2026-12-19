# 校园路路通 — 校园无障碍服务网站

黑客松项目（总时长 1-2 小时）。围绕无障碍设施**报障 → 维修 → 出行 → 帮扶**闭环，语音 Agent 降低操作门槛。目标是**可现场演示的完整闭环原型**，不是生产系统。

## 已确认的需求边界

五个模块（数据看板已明确砍掉，不要加回来）：

1. **语音 Agent**（核心，首页 C 位）：说一句话 → **阿里云 decision model 两段式**：①任务分类（报障 / 找志愿者 / 规划路线 / 查询进度 / 其他）②按任务做枚举槽位抽取（报障：位置+设备+故障详情；陪行/路线：出发点+目的地+时间）→ 生成确认卡片一键执行（建工单、发陪行、路线卡片可跳路线页并预填起终点、查进度）。**语音识别结果先回填输入框（可修改后再点发送，不直接解析）**；解析确认卡片字段可直接编辑（工单：问题描述/地图外地点；陪行：起点/目的地/时间）再确认
2. **无障碍地图**：地图 Tab 为高新校区 Leaflet 教室地图（GaoxinMap，5 栋楼 / 12 层 / 52 个区域，楼层切换 + 教室高亮）。用户与维修管理员共用 `CampusFacilities` 面板：点击「添加设施 / 设施管理」，填写类型、状态、名称、楼宇、楼层和位置说明，点击地图选点（也可聚焦地图按回车选中心），可编辑、删除、查看位置或导航到此。统一数据保存在 `store.campusFacilities`（`localStorage` v3 key、v4 结构），记录带来源标记。可录入普通厕所、无障碍厕所、无障碍电梯、无障碍大门，并保留远程管理员原有的坡道与低位窗口。**维修管理员还可标记楼宇出入口**：类型选「出入口」，必须选择所在楼宇及是否可无障碍通行，楼层固定为地面 1F，数据保存 `accessible: true/false`；其他角色可查看和导航但不能编辑或新增出入口。
3. **报障工单**：表单选择点位 + 描述 + 照片（**支持网页相机直接拍照** getUserMedia 实时预览截帧，也支持选择图片文件；均压缩为 ≤480px JPEG dataURL）→ 提交；状态流：待处理 → 维修中 → 已完成。**支持示意地图外地点**（如「信日大楼B区」）：生成文字地点工单（facilityId=null + locationText/facilityLabel），不联动地图与路线。校内统一设施会投影到 `store.facilities` 兼容层，因此管理员录入的校内点位会出现在报障下拉与语音枚举中；报障使其不可用，管理员完成维修后恢复可用。
4. **路线建议**：示意校区基于楼宇连通图避障；高新校区基于 OSM 路网支持任意两点路径规划。**普通导航**在选择起终点楼宇时比较已标记的可用出入口（含无障碍大门），选整段路程最短的起终点出入口组合，所有已标记出入口均不可用时提示错误，没有标记则保持最近道路接入。**残章导航**只使用 `accessible: true` 的出入口或无障碍大门以及可用电梯，避开停用的道路大门，可选途经无障碍厕所；仅普通通行的出入口不会用于残章导航。
5. **志愿者陪行**：发布目的地/时间/备注 → 志愿者接单 → 状态流转（待接单/已接单/已完成）

闭环：语音报障 → 生成工单 → 地图点位变红 → 路线自动绕开 → 后勤改状态 → 地图恢复。

## 三类用户（顶栏角色切换器，单页内切换）

- `disabled` **残障人士**（默认）：全部 5 个模块（语音助手 / 地图 / 报障工单 / 路线建议 / 志愿者陪行；陪行页可发布求助，无接单按钮）；无障碍地图上可标注**体验标记**
- `volunteer` **志愿者**：报障工单（仅提交+查看，无推进按钮）、无障碍地图（标注体验标记）、志愿者陪行（接单大厅：我来接单 / 完成陪行，无发布表单）
- `admin` **维修管理员**：报障工单（查看 + 更新处理状态：开始维修 / 完成维修，无提交表单）+ 无障碍地图（与用户共用 `CampusFacilities` 统一提交/维护面板，录入默认可用，保存到 `store.campusFacilities` 并同步报障/语音兼容记录；可标记普通或无障碍出入口，供普通/残章导航接入）
- **体验标记（独立于无障碍点位）**：残障人士/志愿者在 GaoxinMap 上「在地图上标记体验点」→ 点地图选点 → 选 友好/不友好 + 1-5 分 + 备注 + 照片（PhotoPicker：拍照/选图，≤480px JPEG）→ `store.communityMarks`（localStorage 持久化）。地图上显示圆角方块标记（友=青绿 #2f8f8a / 差=红 #b3452f），点击弹窗显示评分、备注、照片；所有角色可见；标点模式下屏蔽教室/楼宇点击
- **设施评价**：残障人士/志愿者在 GaoxinMap 侧栏「设施评价」面板选择无障碍点位（store.facilities：统一设施投影）→ 1-5 分 + 评价文字 + 照片（PhotoPicker）→ `store.facilityReviews`（facilityId 关联）；选中点位后列表展示已有评价（评分/文字/照片/时间），所有角色（含管理员）可见，管理员只读。**地图上选中无障碍点位也能看评价**：所有点位均为 CampusFacilities 的 pin，点击弹出 `buildFacilityPopup`（lib/facilityPopup.js）：名称 + 平均分/条数 + 最新 5 条评价（分数/时间/文字/照片），弹窗带「查看 / 编辑设施」入口
- **统一设施数据（v4）**：**16 个内置无障碍点位本身就是统一设施**（`seedCampusFacilities` 从 seed.facilities 转换：wing/type/floors/status，source: 'seed'），初始化进 `store.campusFacilities`，与用户/管理员录入共用同一面板（列表/编辑/删除/导航到此，标签「内置点位」）；`store.facilities` 是统一设施的兼容投影（含 16 点位的 SVG x/y，报障/语音枚举/示意路线用）；旧 localStorage 迁移时自动补入缺失的内置点位并保留报障改过的状态
- 定义在 `store.js` 的 `ROLE_TABS` / `ROLE_LABEL`；`store.role` 随 store 持久化到 localStorage（旧值自动归一为 disabled）；切换角色时若当前 Tab 不允许则跳到第一个允许 Tab

## 技术方案（已确认）

- **前端**：Vite + Vue 3（`<script setup>`）+ 纯 CSS，无路由库，单页 Tab 切换
- **数据**：无后端。`localStorage` 持久化 + 内置种子数据，刷新不丢
- **语音识别**：本地 SenseVoiceSmall（`iic/SenseVoiceSmall`），FunASR 加载
  - 模型路径：`C:/Users/afly/.cache/modelscope/models/iic--SenseVoiceSmall/snapshots/master`
  - 已验证：16GB 显存级 GPU `cuda:0`，加载 ~15s（服务启动时一次性预热），推理 ~0.35s/句
  - 输出带 `<|zh|><|NEUTRAL|><|Speech|><|withitn|>` 特殊标签，必须剥掉
  - 接入：`asr_server.py`（Python 标准库 HTTP，零新依赖，端口 8765）暴露 `POST /api/asr`；前端 Web Audio API 录音 → 16kHz 单声道 WAV → POST → 识别文本
- **意图理解**：阿里云 **decision model**（`dashscope` SDK，`decision_service.py` 集成在本地 8765 服务，`POST /api/decision`，Vite 代理）
  - 两段式：①`task` choice 题分类（report_ticket / escort_request / plan_route / query_progress / other）②按任务发 choice 题抽槽位。**criteria 由前端传入的数据库枚举生成（楼宇 id/名+别名、设施 id/名），模型只能选 criteria 的 key，落库值一定是数据库里存在的**；前端再做一遍枚举校验（非法 id 丢弃、设施与楼宇冲突时纠正）
  - 报障的「故障详情」与陪行「时间」为自由文本，由规则抽取（extractIssue / extractTime），卡片里可再编辑
  - 地点选 `none` 且规则能抽出地名 → 走地图外文字地点工单（如「信日大楼B区」）
  - 凭据放 `.env`：`DASHSCOPE_API_KEY` / `DASHSCOPE_WORKSPACE_ID` / `DASHSCOPE_REGION`（cn-beijing），约 150-600ms/次
  - **必须有规则解析兜底**：decision 服务不可用/超时/返回异常时，关键词规则解析地点/设施/问题/意图，演示不能翻车（界面徽标区分「决策模型 / 规则解析」）
  - 文本输入框与语音走同一条解析链路
- **DeepSeek API（生成类任务专用，已保留）**：decision model 只做分类/枚举选择、不生成文本；路线自然语言讲解、实时无障碍语音导航播报、多轮追问等自由文本生成用 DeepSeek
  - Vite 代理 `/api/llm` → DeepSeek（loadEnv 注入 Authorization，key 不进前端代码），key 放 `.env` 的 `DEEPSEEK_API_KEY`
  - 通用调用助手：`src/lib/llm.js` 的 `askLLM(messages, { json, timeout, temperature })`，支持 JSON 模式
  - **语音纠错层（已接入）**：语音输入先过 DeepSeek 基于数据库词表（楼宇名+别名/设施名/设施类型）纠正 ASR 同音错字（如「图书管」→「图书馆」），再走 decision；纠错结果显示在用户气泡（「已按校园词库纠正：…」），纠正后文本也用于故障详情/陪行备注；文本输入仅在 decision 结果可疑（task=other 或关键槽位 none）时纠错重跑；DeepSeek 不可用静默跳过；纠错结果仍有长度防改写保护
  - 其余新功能（路线讲解/语音导航等）按需调用 askLLM
- **视觉**：温暖人文风 —— 米白底、陶土橙主色、大圆角卡片、大字号大按钮（契合无障碍主题），界面中文

## 目录结构（规划）

```
asr_server.py          # 本地 AI 服务 (8765)：/api/asr 语音识别 + /api/decision 决策模型
decision_service.py    # 阿里云 decision model 两段式（任务分类 + 枚举槽位抽取）
启动.bat                # 一键拉起本地 AI 服务 + Vite dev server
.env.example           # DASHSCOPE_API_KEY / DASHSCOPE_WORKSPACE_ID / DASHSCOPE_REGION / DEEPSEEK_API_KEY
vite.config.js         # /api/asr、/api/decision → 127.0.0.1:8765；/api/llm → DeepSeek（注入 Authorization）
src/
  main.js / App.vue / style.css
  store.js             # 响应式 store + localStorage + 全部业务动作
  data/seed.js         # 高新区 5 栋楼（图书教育中心/信智大楼/3号学科楼/2号学科楼/师生活动中心，含 floors 楼层表）、16 个内置无障碍点位（x/y 供路线页 SVG，lat/lng 供 GaoxinMap；seedCampusFacilities 转为统一设施格式）、6 条连通步道、地标（南北东西门）、种子工单/陪行；localStorage key v3
  lib/agent.js         # decision model 结果映射 + 规则解析兜底 + 枚举校验
  lib/llm.js           # DeepSeek 通用调用助手（生成类任务：路线讲解/语音导航等）
  lib/speech.js        # 录音 → 16k WAV → /api/asr
  lib/route.js         # Dijkstra 避障路线
  components/          # AgentPanel / CampusMap / TicketPanel / RoutePanel / EscortPanel / GaoxinMap(体验标记+评价入口) / CampusNavigation / CampusFacilities(统一设施面板) / FacilityReviewPanel(设施评价) / PhotoPicker(拍照/选图复用)
```

## 运行与验证

- 前端：`npm run dev`（默认 5173）；构建：`npm run build` 必须通过
- 本地 AI 服务：`python asr_server.py`（启动需 ~15-20s 预热；/api/asr + /api/decision 同一个服务）
- 一键启动：`启动.bat`（同时拉起本地 AI 服务 + 前端并打开浏览器）
- 纯逻辑断言：`npm test`（scripts/test-logic.mjs：规则解析 + decision 结果映射 + Dijkstra 路线，共 27 项）
- UI 走查：`node scripts/ui-check.mjs`（playwright-core 驱动本机浏览器无头，覆盖角色、地图、工单、导航和统一设施入口，截图输出到 `.verify/`）
- 演示链路走查：语音/文本报障 → 工单生成 → 地图变红 → 路线绕行 → 陪行发布/接单 → 后勤推进 → 地图恢复

## 项目约定

- 遵循用户全局编码原则：先思考再写、保持简洁、精准修改、目标驱动（每步有验证）
- 时间预算极紧：不做推测式设计、不引多余依赖、不写用不上的抽象
- 用户为研究生，中文交流；界面文案全中文
- 演示浏览器不限制（SenseVoice 本地方案不依赖 Edge/Chrome 的 Web Speech）
