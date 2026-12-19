# 无碍校园 · LuLuTong

中国科学技术大学（USTC）高新校区校园无障碍服务网站：围绕无障碍设施的**报障 → 维修 → 出行 → 帮扶**闭环，语音 Agent 降低操作门槛。

## 功能

| 模块 | 说明 |
|---|---|
| 语音助手 | 说一句话（本地 SenseVoice 识别）→ DeepSeek 基于数据库词表纠错 ASR 错字 → 阿里云 decision model 两段式：先任务分类（报障 / 找志愿者 / 规划路线 / 查询进度），再按任务抽取枚举槽位（位置/设备只能取数据库里的值）→ 卡片式一键确认；服务不可用时自动降级规则解析 |
| 无障碍地图 | 高新校区教室地图（Leaflet，5 栋楼 / 12 层 / 52 个区域，楼层切换与教室高亮）；用户与管理员共用的设施面板可提交、编辑普通厕所、无障碍厕所、无障碍电梯、无障碍大门等校内设施；维修管理员可标记楼宇出入口并设置是否可无障碍通行，其他角色可查看但不可编辑；记录保存在本机并带来源标记 |
| 报障工单 | 表单提交（点位/描述/网页相机拍照），状态流 待处理 → 维修中 → 已完成；支持地图外地点；管理员录入的校内设施会同步进入报障下拉与语音枚举，报障和完工状态同步回设施与导航 |
| 路线建议 | 高新校区基于 OSM 路网支持校内任意两点规划路线。普通导航接入可用出入口并比较整段路线，残章导航只使用确认可无障碍通行的出入口或大门及可用电梯，避开停用道路大门，可选途经无障碍厕所。示意校区保留 Dijkstra 避障演示 |
| 志愿者陪行 | 发布目的地/时间/备注 → 志愿者接单 → 完成 |
| 体验标记 | 残障人士 / 志愿者在地图上点击标注「对残障人士友好 / 不友好」的地点：友好度打分（1-5）+ 备注 + 拍照上传，与无障碍设施点位分开存储；点击标记查看评分与照片 |
| 多角色界面 | 顶栏切换身份：残障人士（全部功能 + 提交设施 + 体验标记）/ 志愿者（报障 + 陪行接单 + 体验标记）/ 维修管理员（查看和更新报障状态 + 通过统一设施面板维护校内设施、标记普通或无障碍出入口） |

## 技术栈

- 前端：Vite + Vue 3 + 纯 CSS（无后端，localStorage 持久化 + 种子数据）
- 语音识别：本地 SenseVoiceSmall（FunASR，`asr_server.py`，端口 8765）
- 意图理解：阿里云 decision model（dashscope SDK，`decision_service.py` 两段式：任务分类 + 枚举槽位抽取，凭据放 `.env`）
- 生成类任务：DeepSeek API（`src/lib/llm.js` 通用助手，经 Vite 代理 `/api/llm`；预留给路线讲解、语音导航播报等）

## 运行

```bash
npm install
cp .env.example .env   # 填入 DASHSCOPE_API_KEY / DASHSCOPE_WORKSPACE_ID / DASHSCOPE_REGION（不填则走规则解析兜底）
python asr_server.py   # 本地 AI 服务（约 15 秒预热，需 funasr + SenseVoiceSmall 模型）：/api/asr + /api/decision
npm run dev            # http://localhost:5173
```

Windows 下可直接双击 `启动.bat` 一键拉起 ASR 服务 + 前端。

## 验证

```bash
npm test                    # 逻辑断言（规则解析 + decision 映射 + 路线），27 项
npm run build               # 构建
node scripts/ui-check.mjs   # Playwright 驱动本机 Edge 无头走查 5 个模块（需 dev server 已启动）
```
