import assert from 'node:assert/strict'
import { parseByRules, resolveFacility, fromDecision } from '../src/lib/agent.js'
import { suggestRoute } from '../src/lib/route.js'
import { facilities } from '../src/data/seed.js'

let passed = 0
function t(name, fn) {
  try {
    fn()
    passed++
    console.log('ok -', name)
  } catch (e) {
    console.error('FAIL -', name)
    throw e
  }
}

const withStatus = (id, status) => facilities.map((f) => (f.id === id ? { ...f, status } : { ...f }))
const allOk = () => facilities.map((f) => ({ ...f, status: 'ok' }))
const withFault = (...ids) => allOk().map((f) => (ids.includes(f.id) ? { ...f, status: 'fault' } : f))

// ---------- 规则解析（高新区 5 栋楼） ----------
t('报障：图书教育中心的无障碍卫生间门锁坏了', () => {
  const r = parseByRules('图书教育中心的无障碍卫生间门锁坏了')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, 'gt')
  assert.equal(r.facilityType, 'restroom')
  assert.equal(r.issue, '门锁坏了')
  const f = resolveFacility(r, facilities)
  assert.equal(f.id, 'f3')
})

t('报障：3号学科楼的电梯卡住了', () => {
  const r = parseByRules('3号学科楼的电梯卡住了')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, 'b3')
  assert.equal(r.facilityType, 'elevator')
  assert.equal(r.issue, '卡住了')
  assert.equal(resolveFacility(r, facilities).id, 'f8')
})

t('报障：二号学科楼的电梯坏了（别名）', () => {
  const r = parseByRules('二号学科楼的电梯坏了')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, 'b2')
  assert.equal(resolveFacility(r, facilities).id, 'f11')
})

t('查询：查询我的报修进度', () => {
  const r = parseByRules('查询我的报修进度')
  assert.equal(r.intent, 'query_ticket')
})

t('陪行：我需要有人陪我去师生活动中心', () => {
  const r = parseByRules('我需要有人陪我去师生活动中心')
  assert.equal(r.intent, 'escort_request')
  assert.equal(r.destinationId, 'sh')
  assert.equal(r.fromId, null)
})

t('陪行：志愿者从信智大楼陪我到3号学科楼 + 时间', () => {
  const r = parseByRules('明天上午9点志愿者从信智大楼陪我到3号学科楼')
  assert.equal(r.intent, 'escort_request')
  assert.equal(r.fromId, 'xz')
  assert.equal(r.destinationId, 'b3')
  assert.equal(r.time, '明天上午9点')
})

t('路线：从图书教育中心到3号学科楼怎么走', () => {
  const r = parseByRules('从图书教育中心到3号学科楼怎么走')
  assert.equal(r.intent, 'plan_route')
  assert.equal(r.fromId, 'gt')
  assert.equal(r.destinationId, 'b3')
})

t('无匹配意图时返回 unknown 且给出示例回复', () => {
  const r = parseByRules('今天天气怎么样')
  assert.equal(r.intent, 'unknown')
  assert.ok(r.reply.includes('图书教育中心'))
})

t('地点+设施无故障词也视为报障', () => {
  const r = parseByRules('师生活动中心低位窗口占用')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.issue, '占用')
})

t('楼宇存在但无该类设施时 resolveFacility 为 null', () => {
  const r = parseByRules('师生活动中心的卫生间坏了')
  assert.equal(r.locationId, 'sh')
  assert.equal(r.facilityType, 'restroom')
  assert.equal(resolveFacility(r, facilities), null)
})

t('地图外地点也能报障：信日大楼B区的无障碍卫生间', () => {
  const r = parseByRules('我现在在信日大楼B区，我发现这里的无障碍卫生间坏了，我需要报修，请你帮我提交报账工单。')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, null)
  assert.equal(r.locationText, '信日大楼B区')
  assert.equal(r.facilityType, 'restroom')
  assert.equal(r.issue, '坏了')
  assert.equal(resolveFacility(r, facilities), null)
})

t('地图外地点：科研楼二楼的电梯坏了', () => {
  const r = parseByRules('科研楼二楼的电梯坏了')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, null)
  assert.equal(r.locationText, '科研楼')
  assert.equal(r.facilityType, 'elevator')
})

// ---------- 路线（种子状态：f4 师生活动中心1F无障碍坡道 故障 → e2 西侧步道阻断） ----------
t('种子状态：师生活动中心→信智大楼 避开阻断路段绕行且给出原因', () => {
  const r = suggestRoute('sh', 'xz', facilities)
  assert.equal(r.reachable, true)
  assert.deepEqual(r.path, ['sh', 'b3', 'gt', 'xz'])
  assert.equal(r.detours.length, 1)
  assert.equal(r.detours[0].facility, '师生活动中心1F无障碍坡道')
  assert.equal(r.detours[0].reason, '故障')
})

t('坡道修复后：师生活动中心→信智大楼 恢复直达（经图书教育中心）', () => {
  const r = suggestRoute('sh', 'xz', allOk())
  assert.equal(r.reachable, true)
  assert.deepEqual(r.path, ['sh', 'gt', 'xz'])
  assert.equal(r.detours.length, 0)
})

t('报修图书教育中心1F无障碍坡道后：图书教育中心→3号学科楼 绕行', () => {
  const r = suggestRoute('gt', 'b3', withFault('f1'))
  assert.equal(r.reachable, true)
  assert.ok(!r.edgeIds.includes('e3'))
  assert.deepEqual(r.path, ['gt', 'sh', 'b3'])
  assert.ok(r.detours.some((d) => d.facility === '图书教育中心1F无障碍坡道' && d.reason === '故障'))
})

t('占用状态同样阻断路线（f7 占用 → 3号学科楼→2号学科楼 绕行）', () => {
  const fs = allOk().map((f) => (f.id === 'f7' ? { ...f, status: 'occupied' } : f))
  const r = suggestRoute('b3', 'b2', fs)
  assert.equal(r.reachable, true)
  assert.ok(!r.edgeIds.includes('e5'))
  assert.deepEqual(r.path, ['b3', 'gt', 'xz', 'b2'])
  assert.ok(r.detours.some((d) => d.facility === '3号学科楼1F无障碍坡道' && d.reason === '占用/维护'))
})

t('信智大楼所有入口通道阻断时不可达', () => {
  const r = suggestRoute('gt', 'xz', withFault('f10', 'f13'))
  assert.equal(r.reachable, false)
})

t('起点终点相同', () => {
  const r = suggestRoute('gt', 'gt', facilities)
  assert.equal(r.reachable, true)
  assert.deepEqual(r.path, ['gt'])
  assert.equal(r.length, 0)
})

// ---------- decision model 结果映射（枚举值落库校验） ----------
t('决策结果：报障（图书教育中心+卫生间）→ 映射为可解析设施', () => {
  const r = fromDecision({ task: 'report_ticket', fields: { location: 'gt', facility: 'f3' } }, '图书教育中心的无障碍卫生间门锁坏了')
  assert.equal(r.source, 'decision')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, 'gt')
  assert.equal(r.facilityType, 'restroom')
  assert.equal(r.issue, '门锁坏了')
  assert.equal(resolveFacility(r, facilities).id, 'f3')
})

t('决策结果：地点 none（信日大楼B区）→ 走地图外工单', () => {
  const r = fromDecision(
    { task: 'report_ticket', fields: { location: 'none', facility: 'f3' } },
    '我现在在信日大楼B区，我发现这里的无障碍卫生间坏了，我需要报修，请你帮我提交报账工单。'
  )
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, null)
  assert.equal(r.locationText, '信日大楼B区')
  assert.equal(r.facilityType, 'restroom')
})

t('决策结果：设施与楼宇冲突时按楼宇内同类型设施纠正/丢弃', () => {
  const r = fromDecision({ task: 'report_ticket', fields: { location: 'b2', facility: 'f3' } }, '2号学科楼的卫生间坏了')
  assert.equal(r.locationId, 'b2')
  assert.equal(r.facilityType, 'restroom')
  assert.equal(resolveFacility(r, facilities).id, 'f12')
})

t('决策结果：陪行（师生活动中心→信智大楼）+ 时间抽取', () => {
  const r = fromDecision(
    { task: 'escort_request', fields: { from: 'sh', to: 'xz' } },
    '我明天早上想找人陪我从师生活动中心去信智大楼'
  )
  assert.equal(r.intent, 'escort_request')
  assert.equal(r.fromId, 'sh')
  assert.equal(r.destinationId, 'xz')
  assert.equal(r.time, '明天早上')
})

t('决策结果：规划路线（图书教育中心→信智大楼）', () => {
  const r = fromDecision({ task: 'plan_route', fields: { from: 'gt', to: 'xz' } }, '从图书教育中心到信智大楼怎么走')
  assert.equal(r.intent, 'plan_route')
  assert.equal(r.fromId, 'gt')
  assert.equal(r.destinationId, 'xz')
})

t('决策结果：查询进度', () => {
  const r = fromDecision({ task: 'query_progress', fields: {} }, '帮我看看之前报修的修好没有')
  assert.equal(r.intent, 'query_ticket')
})

t('决策结果：非法的枚举 id 一律丢弃', () => {
  const r = fromDecision({ task: 'plan_route', fields: { from: 'fake_building', to: 'xz' } }, '去信智大楼怎么走')
  assert.equal(r.fromId, null)
  assert.equal(r.destinationId, 'xz')
})

t('决策结果：other → unknown', () => {
  const r = fromDecision({ task: 'other', fields: {} }, '今天天气怎么样')
  assert.equal(r.intent, 'unknown')
})

t('管理员新录入的点位可被 decision 结果映射解析（facilityList 动态）', () => {
  const extra = [...facilities, { id: 'f17', name: '图书教育中心2F无障碍卫生间', type: 'restroom', buildingId: 'gt', floor: '2F', status: 'ok' }]
  const r = fromDecision({ task: 'report_ticket', fields: { location: 'gt', facility: 'f17' } }, '图书教育中心2F的无障碍卫生间门把手坏了', extra)
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, 'gt')
  assert.equal(r.facilityType, 'restroom')
  assert.equal(resolveFacility(r, extra).id, 'f17')
})

console.log(`\n全部通过：${passed} 项`)
