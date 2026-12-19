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

// ---------- 规则解析（USTC 东区楼宇） ----------
t('报障：图书馆的无障碍卫生间门锁坏了', () => {
  const r = parseByRules('图书馆的无障碍卫生间门锁坏了')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, 'lib')
  assert.equal(r.facilityType, 'restroom')
  assert.equal(r.issue, '门锁坏了')
  const f = resolveFacility(r, facilities)
  assert.equal(f.id, 'f3')
})

t('报障：教学一楼的电梯卡住了', () => {
  const r = parseByRules('教学一楼的电梯卡住了')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, 't1')
  assert.equal(r.facilityType, 'elevator')
  assert.equal(r.issue, '卡住了')
  assert.equal(resolveFacility(r, facilities).id, 'f5')
})

t('报障：二教的电梯坏了（别名）', () => {
  const r = parseByRules('二教的电梯坏了')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, 't2')
  assert.equal(resolveFacility(r, facilities).id, 'f9')
})

t('查询：查询我的报修进度', () => {
  const r = parseByRules('查询我的报修进度')
  assert.equal(r.intent, 'query_ticket')
})

t('陪行：我需要有人陪我去食堂', () => {
  const r = parseByRules('我需要有人陪我去食堂')
  assert.equal(r.intent, 'escort_request')
  assert.equal(r.destinationId, 'canteen')
  assert.equal(r.fromId, null)
})

t('陪行：志愿者从宿舍区陪我到图书馆 + 时间', () => {
  const r = parseByRules('明天上午9点志愿者从宿舍区陪我到图书馆')
  assert.equal(r.intent, 'escort_request')
  assert.equal(r.fromId, 'dorm')
  assert.equal(r.destinationId, 'lib')
  assert.equal(r.time, '明天上午9点')
})

t('陪行：校医院目的地', () => {
  const r = parseByRules('我需要有人陪我去校医院')
  assert.equal(r.intent, 'escort_request')
  assert.equal(r.destinationId, 'hospital')
})

t('无匹配意图时返回 unknown 且给出示例回复', () => {
  const r = parseByRules('今天天气怎么样')
  assert.equal(r.intent, 'unknown')
  assert.ok(r.reply.includes('图书馆'))
})

t('地点+设施无故障词也视为报障', () => {
  const r = parseByRules('食堂低位窗口占用')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.issue, '占用')
})

t('楼宇存在但无该类设施时 resolveFacility 为 null', () => {
  const r = parseByRules('运动场的卫生间坏了')
  assert.equal(r.locationId, 'field')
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

// ---------- 路线（种子状态：f8 学生公寓入口坡道 故障 → e3 图书馆—公寓步道阻断） ----------
t('种子状态：学生公寓→图书馆 避开阻断路段绕行且给出原因', () => {
  const r = suggestRoute('dorm', 'lib', facilities)
  assert.equal(r.reachable, true)
  assert.deepEqual(r.path, ['dorm', 'field', 'lib'])
  assert.equal(r.detours.length, 1)
  assert.equal(r.detours[0].facility, '学生公寓入口坡道')
  assert.equal(r.detours[0].reason, '故障')
})

t('f8 修复后：学生公寓→图书馆 恢复直达', () => {
  const r = suggestRoute('dorm', 'lib', withStatus('f8', 'ok'))
  assert.equal(r.reachable, true)
  assert.deepEqual(r.path, ['dorm', 'lib'])
  assert.equal(r.detours.length, 0)
})

t('报修图书馆正门坡道后：教学一楼→图书馆 绕行', () => {
  const r = suggestRoute('t1', 'lib', withStatus('f1', 'fault'))
  assert.equal(r.reachable, true)
  assert.ok(!r.edgeIds.includes('e1'))
  assert.deepEqual(r.path, ['t1', 't2', 'canteen', 'lib'])
  assert.ok(r.detours.some((d) => d.facility === '图书馆正门坡道' && d.reason === '故障'))
})

t('占用状态同样阻断路线（f9 占用 → e9 阻断）', () => {
  const r = suggestRoute('t2', 't5', withStatus('f9', 'occupied'))
  assert.equal(r.reachable, true)
  assert.ok(!r.edgeIds.includes('e9'))
  assert.deepEqual(r.path, ['t2', 't1', 't5'])
  assert.ok(r.detours.some((d) => d.facility === '第二教学楼无障碍电梯' && d.reason === '占用/维护'))
})

t('图书馆所有入口通道阻断时不可达', () => {
  let fs = withStatus('f8', 'fault')
  fs = fs.map((f) => (f.id === 'f11' ? { ...f, status: 'fault' } : f))
  const r = suggestRoute('dorm', 'lib', fs)
  assert.equal(r.reachable, false)
})

t('起点终点相同', () => {
  const r = suggestRoute('lib', 'lib', facilities)
  assert.equal(r.reachable, true)
  assert.deepEqual(r.path, ['lib'])
  assert.equal(r.length, 0)
})

// ---------- 规则解析：规划路线 ----------
t('路线：从学生公寓到图书馆怎么走', () => {
  const r = parseByRules('从学生公寓到图书馆怎么走')
  assert.equal(r.intent, 'plan_route')
  assert.equal(r.fromId, 'dorm')
  assert.equal(r.destinationId, 'lib')
})

// ---------- decision model 结果映射（枚举值落库校验） ----------
t('决策结果：报障（图书馆+卫生间）→ 映射为可解析设施', () => {
  const r = fromDecision({ task: 'report_ticket', fields: { location: 'lib', facility: 'f3' } }, '图书馆的无障碍卫生间门锁坏了')
  assert.equal(r.source, 'decision')
  assert.equal(r.intent, 'create_ticket')
  assert.equal(r.locationId, 'lib')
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
  const r = fromDecision({ task: 'report_ticket', fields: { location: 't1', facility: 'f3' } }, '一教的无障碍卫生间坏了')
  assert.equal(r.locationId, 't1')
  assert.equal(r.facilityType, 'restroom')
  assert.equal(resolveFacility(r, facilities).id, 'f4')
})

t('决策结果：陪行（学生公寓→教学一楼）+ 时间抽取', () => {
  const r = fromDecision(
    { task: 'escort_request', fields: { from: 'dorm', to: 't1' } },
    '我明天早上想找人陪我从学生公寓去一教'
  )
  assert.equal(r.intent, 'escort_request')
  assert.equal(r.fromId, 'dorm')
  assert.equal(r.destinationId, 't1')
  assert.equal(r.time, '明天早上')
})

t('决策结果：规划路线（学生公寓→图书馆）', () => {
  const r = fromDecision({ task: 'plan_route', fields: { from: 'dorm', to: 'lib' } }, '从学生公寓到图书馆怎么走')
  assert.equal(r.intent, 'plan_route')
  assert.equal(r.fromId, 'dorm')
  assert.equal(r.destinationId, 'lib')
})

t('决策结果：查询进度', () => {
  const r = fromDecision({ task: 'query_progress', fields: {} }, '帮我看看之前报修的修好没有')
  assert.equal(r.intent, 'query_ticket')
})

t('决策结果：非法的枚举 id 一律丢弃', () => {
  const r = fromDecision({ task: 'plan_route', fields: { from: 'fake_building', to: 'lib' } }, '去图书馆怎么走')
  assert.equal(r.fromId, null)
  assert.equal(r.destinationId, 'lib')
})

t('决策结果：other → unknown', () => {
  const r = fromDecision({ task: 'other', fields: {} }, '今天天气怎么样')
  assert.equal(r.intent, 'unknown')
})

console.log(`\n全部通过：${passed} 项`)
