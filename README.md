# 校园路路通（LuLuTong）

中国科学技术大学（USTC）高新校区校园无障碍服务网站：围绕无障碍设施的 **报障 → 维修 → 出行 → 帮扶** 闭环，用语音 Agent 降低操作门槛，让每一位同学都能顺畅出行。

## 项目简介

校园里的无障碍设施（坡道、无障碍电梯、无障碍卫生间、低位窗口、出入口…）坏了没人报、出门不知道哪条路能走、需要陪同找不到人——「校园路路通」把这些问题收在一个页面里：

- **说一句话就能办事**：语音 / 文字输入 → 自动识别意图与结构化字段 → 卡片确认 → 建工单 / 查进度 / 找志愿者 / 规划路线
- **地图即真相**：高新校区教室地图上叠加统一的无障碍设施点位、出入口、体验标记与设施评价，点一下就能看到状态和大家的真实反馈
- **路线会避开坏掉的设施**：普通导航 + 残障导航（优先可用出入口/电梯、可选途经无障碍厕所、避开停用大门）
- **三类角色各司其职**：残障人士（使用全部功能）、志愿者（报障 + 接陪行任务 + 体验标记）、维修管理员（处理工单 + 维护设施与出入口）

## 功能一览

| 模块 | 说明 |
|---|---|
| 语音助手 | 说一句话（本地 SenseVoice 识别）→ DeepSeek 基于数据库词表纠错 ASR 错字 → 阿里云 decision model 两段式：先任务分类（报障 / 找志愿者 / 规划路线 / 查询进度），再按任务抽取枚举槽位（位置/设备只能取数据库里的值）→ 卡片式一键确认；服务不可用时自动降级规则解析 |
| 无障碍地图 | 高新校区教室地图（Leaflet，5 栋楼 / 12 层 / 52 个区域，楼层切换与教室高亮）；16 个内置无障碍点位与用户/管理员录入的设施统一管理（设施面板可提交、编辑、导航到此，内置点位带「内置点位」标签）；维修管理员可标记楼宇出入口并设置是否可无障碍通行，其他角色可查看但不可编辑；记录保存在本机并带来源标记；无障碍点位示意地图在路线建议页内 |
| 报障工单 | 表单提交（点位/描述/网页相机拍照），状态流 待处理 → 维修中 → 已完成；支持地图外地点；管理员录入的校内设施会同步进入报障下拉与语音枚举，报障和完工状态同步回设施与导航 |
| 路线建议 | 高新校区基于 OSM 路网支持校内任意两点规划路线。普通导航接入可用出入口并比较整段路线，残障导航只使用确认可无障碍通行的出入口或大门及可用电梯，避开停用道路大门，可选途经无障碍厕所；示意校区保留 Dijkstra 避障演示 |
| 志愿者陪行 | 发布目的地/时间/备注 → 志愿者接单 → 完成 |
| 体验标记 | 残障人士 / 志愿者在地图上点击标注「对残障人士友好 / 不友好」的地点：友好度打分（1-5）+ 备注 + 拍照上传，与无障碍设施点位分开存储；点击标记查看评分与照片 |
| 设施评价 | 残障人士 / 志愿者选择无障碍点位后打分（1-5）+ 写评价 + 传照片；地图上点选无障碍点位弹出评价弹窗（平均分 + 最新评价与照片），所有角色（含维修管理员）可见 |
| 多角色界面 | 顶栏切换身份：残障人士（全部功能 + 提交设施 + 体验标记）/ 志愿者（报障 + 陪行接单 + 体验标记）/ 维修管理员（查看和更新报障状态 + 通过统一设施面板维护校内设施、标记普通或无障碍出入口） |

## 快速开始

环境要求：Node.js 20+、Python 3.10+（含 `funasr` 与本地 SenseVoiceSmall 模型，见 `asr_server.py` 的 `MODEL_DIR`）。

```bash
npm install
cp .env.example .env   # 填入 DASHSCOPE_API_KEY / DASHSCOPE_WORKSPACE_ID / DASHSCOPE_REGION 与 DEEPSEEK_API_KEY（不填则自动走规则解析兜底）
python asr_server.py   # 本地 AI 服务：/api/asr 语音识别 + /api/decision 决策模型（约 15 秒预热，端口 8765）
npm run dev            # http://localhost:5173
```

Windows 下可直接双击 `启动.bat` 一键拉起本地 AI 服务 + 前端并打开浏览器。

> 说明：`DASHSCOPE_*` 用于 decision model（意图理解），`DEEPSEEK_API_KEY` 用于语音纠错与生成类任务；两者都可缺省，缺省时语音 Agent 自动降级为本地规则解析，其它功能不受影响。

## 演示流程建议

1. **语音报障闭环**：首页说/点「图书教育中心的无障碍卫生间门锁坏了」→ 确认工单 → 切「维修管理员」在报障工单里「开始维修 / 完成维修」→ 地图 pin 状态随之变化
2. **无障碍地图**：切「无障碍地图」→ 选楼宇/楼层看教室；点「＋ 添加设施 / 校内设施」看 16 个内置点位，可添加/编辑/导航；点地图上的点位 pin 看设施评价（平均分 + 最新评价 + 照片）
3. **体验标记与评价**：切「残障人士」→ 地图侧栏「在地图上标记体验点」（友好/不友好 + 打分 + 备注 + 拍照）；「设施评价」给无障碍点位打分评价
4. **导航**：路线建议 Tab → 普通导航 / 残障导航切换、途经无障碍厕所；路线页面下方保留示意校区故障绕行演示
5. **志愿者陪行**：残障人士发布求助 → 切「志愿者」接单 → 完成

## 技术架构

- **前端**：Vite + Vue 3（`<script setup>`）+ 纯 CSS + Leaflet，单页 Tab；无后端，数据用 `localStorage` 持久化 + 内置种子数据
- **语音识别**：本地 SenseVoiceSmall（FunASR）→ `asr_server.py` 暴露 `POST /api/asr`（前端 Web Audio 录音转 16kHz WAV 上传），Vite 代理转发
- **意图理解**：阿里云 decision model（dashscope SDK，`decision_service.py`，`POST /api/decision`）两段式——任务分类 → 按任务的枚举槽位抽取（choice 题 criteria 来自数据库枚举，模型只能选 key）；语音输入先经 DeepSeek 按数据库词表纠错，失败自动降级规则解析
- **生成类任务**：DeepSeek API（`src/lib/llm.js` 通用助手，经 Vite 代理 `/api/llm`；预留给路线讲解、语音导航播报等）
- **路线规划**：高新校区基于本地 OSM 路网（`lib/campusRoute.js`，普通 / 残障导航两套成本），示意校区为楼宇连通图 Dijkstra（`lib/route.js`）
- **数据模型**：统一设施 `store.campusFacilities`（v4，含 16 个内置点位 `source: seed`，投影回 `store.facilities` 供报障/语音/示意路线）、工单、陪行、体验标记 `communityMarks`、设施评价 `facilityReviews`

```
asr_server.py          本地 AI 服务 (8765)：/api/asr 语音识别 + /api/decision 决策模型
decision_service.py    阿里云 decision model 两段式（任务分类 + 枚举槽位抽取）
启动.bat                一键拉起本地 AI 服务 + Vite dev server
vite.config.js         /api/asr、/api/decision → 127.0.0.1:8765；/api/llm → DeepSeek（代理注入 Authorization）
src/
  App.vue / style.css
  store.js            响应式 store + localStorage + 全部业务动作
  data/seed.js        5 栋楼（含楼层）、16 个内置无障碍点位、连通步道、种子工单/陪行
  data/gaoxin-*.json  高新校区 OSM 路网 / 楼宇轮廓 / 教室 GeoJSON
  lib/agent.js        decision 结果映射 + 规则解析兜底 + DeepSeek 词表纠错
  lib/llm.js          DeepSeek 通用调用助手
  lib/speech.js       录音 → 16k WAV → /api/asr
  lib/route.js        示意校区 Dijkstra 避障路线
  lib/campusRoute.js  高新校区 OSM 路网 + 无障碍选路
  lib/facilityPopup.js 地图点位评价弹窗
  components/         AgentPanel / GaoxinMap / CampusNavigation / CampusFacilities / FacilityReviewPanel
                      / PhotoPicker / TicketPanel / RoutePanel / CampusMap / EscortPanel
```

## 测试与验证

```bash
npm test                    # 三套逻辑断言：规则解析/decision 映射/Dijkstra（27 项）+ 教室 GeoJSON + 高新校区路径与无障碍选路
npm run build               # 生产构建
node scripts/ui-check.mjs   # Playwright 驱动本机 Edge 无头全流程走查（需 dev server 与本地 AI 服务已启动，截图在 .verify/）
```

`ui-check.mjs` 覆盖：语音报障建单 → 查询 → 陪行 → 服务器预填与导航 → 教室地图 → 管理员录入设施/出入口与工单推进 → 残障人士看点位/体验标记/设施评价/点位弹窗 → 高新校区导航（交换/清空/地址选择/教室导航/残障导航途经厕所）→ 志愿者接单。

## 说明与边界

- 无障碍点位、教室边界、体验数据均为演示用模拟 / 用户本机录入数据，保存在当前浏览器的 `localStorage`（key `wuaixiaoyuan_v3`，v4 结构，旧数据自动迁移）
- 残障导航仅基于已标注的大门/出入口/电梯/厕所状态，楼内通道信息默认待确认，路线页会给出相应提示
- 语音识别使用本地模型；`.env` 中的阿里云与 DeepSeek Key 不会被提交（`.gitignore` 已忽略）

## 致谢

协作者：Annya（高新校区 Leaflet 教室地图、OSM 路径规划与残障导航、统一设施面板与出入口、无障碍选路测试）
