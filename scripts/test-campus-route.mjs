import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseFloors } from '../src/lib/campusFacilities.js'
import { createCampusRouter } from '../src/lib/campusRoute.js'

assert.deepEqual(parseFloors('4，1,2、4', 'elevator'), [1, 2, 4])
assert.equal(parseFloors('1', 'elevator'), null)
assert.equal(parseFloors('1,2', 'toilet'), null)
assert.equal(parseFloors('', 'gate'), null)
assert.deepEqual(parseFloors('1', 'entrance'), [1])
assert.equal(parseFloors('1,2', 'entrance'), null)

const read = name => JSON.parse(readFileSync(new URL('../src/data/' + name, import.meta.url)))
const road = (coordinates, highway = 'footway') => ({
  properties: { kind: 'road', highway },
  geometry: { type: 'LineString', coordinates },
})
const a = [117.121, 31.821], b = [117.122, 31.821], c = [117.122, 31.82]
const d = [117.12, 31.82]
const network = [road([a, b]), road([[...b], c]), road([a, d, c]), road([a, c], 'steps')]
const plan = createCampusRouter(network)

// 两个路外点投影到同一段，路线只取中间一段，不走到路口再折返。
const partial = plan([117.1212, 31.8211], [117.1218, 31.8211])
assert.deepEqual(partial.path, [[117.1212, 31.821], [117.1218, 31.821]])
assert.equal(Math.round(partial.meters), 57)
assert.equal(Math.round(partial.fromOffset), 11)
assert.equal(Math.round(partial.toOffset), 11)
assert.equal(partial.steps[0].direction, '东')

// 跨路口走较短分支，跳过楼梯；正反方向的转向不同。
assert.deepEqual(plan(a, c).path, [a, b, c])
assert.equal(plan(a, c).steps[1].action, '右转')
assert.equal(plan(c, a).steps[1].action, '左转')
assert.deepEqual(plan([117.1215, 31.821], [117.122, 31.8204]).path,
  [[117.1215, 31.821], b, [117.122, 31.8204]])
assert.deepEqual(plan(a, c).path, [a, b, c])
assert.ok(plan(a, a).error)
assert.ok(plan(a, [117.13, 31.822]).error)
assert.ok(createCampusRouter([])(a, b).error)

const building = {
  properties: { kind: 'building' },
  geometry: { type: 'Polygon', coordinates: [[
    [117.1214, 31.8209], [117.1216, 31.8209], [117.1216, 31.8211],
    [117.1214, 31.8211], [117.1214, 31.8209],
  ]] },
}
assert.deepEqual(createCampusRouter([...network, building])(a, c).path, [a, d, c])

// 实际数据回归，校门、楼宇与教室都能接入同一张路网。
const campus = createCampusRouter(read('gaoxin-campus.json').features)
const west = [117.1192, 31.820614], east = [117.128487, 31.82017]
const through = campus(west, east)
assert.ok(through.meters > 880 && through.meters < 1500)
assert.ok(through.path.length > 5)
assert.ok(Math.abs(through.meters - campus(east, west).meters) < 0.001)
const locations = [
  ...read('gaoxin-labels.json').features.map(f => f.geometry.coordinates),
  ...read('gaoxin-classrooms.geojson').features.map(f => f.geometry.coordinates[0][0]),
]
for (const point of locations) {
  const route = campus(west, point)
  assert.ok(route.meters > 0 && Number.isFinite(route.toOffset), point.join(','))
  assert.deepEqual(route.path[0], west)
}
console.log('高新校区路径测试通过，已验证投影、最短路径、转向、异常选点及 ' + locations.length + ' 个校内点位')

// 同一路段中间的道路大门停用，普通导航保持原状，残章导航在两点跨门时绕行。
const gate = { type: 'gate', name: '中门', status: 'closed', point: [117.1215, 31.821], floors: [1] }
const access = { accessible: true, facilities: [gate] }
assert.deepEqual(plan(a, b, { facilities: [gate] }).path, [a, b])
assert.deepEqual(plan(a, b, access).path, [a, d, c, b])
const near = [117.1212, 31.821], far = [117.1218, 31.821]
assert.deepEqual(plan(near, far, access).path, [near, a, d, c, b, far])
assert.deepEqual(plan(a, near, access).path, [a, near])
assert.ok(createCampusRouter([road([a, b])])(near, far, access).error)
assert.deepEqual(plan(a, b, { ...access, facilities: [{ ...gate, status: 'ok' }] }).path, [a, b])
assert.deepEqual(plan(a, b, { ...access, facilities: [{ ...gate, type: 'elevator' }] }).path, [a, b])
assert.deepEqual(plan(a, b, { ...access, facilities: [{ ...gate, wing: '其他楼' }] }).path, [a, b])

// 跨楼层只使用同分区、状态可用且停靠所需楼层的电梯，优先靠近电梯的入口。
const wing = '测试楼'
const door = { ...gate, wing, point: b, status: 'ok', name: '北门' }
const south = { ...door, point: c, name: '南门' }
const lift = { ...south, name: '客梯', type: 'elevator', floors: [1, 2] }
const upstairs = { accessible: true, destination: { wing, level: 2 }, facilities: [door, south, lift] }
assert.deepEqual(plan(a, b, upstairs).endPoint, c)
assert.match(plan(a, b, upstairs).notes.join(), /客梯/)
for (const change of [{ status: 'closed' }, { wing: '其他楼' }, { floors: [1, 3] }, { status: 'unknown' }]) {
  const result = plan(a, b, { ...upstairs, facilities: [door, south, { ...lift, ...change }] })
  assert.deepEqual(result.endPoint, b)
  assert.match(result.notes.join(), /跨层通行待确认/)
}
assert.ok(plan(a, b, { ...upstairs, facilities: [{ ...door, status: 'closed' }] }).error)

// 必选途经点不得用普通厕所、不可用设施或无法跨层的设施替代。
const toilet = { ...south, point: d, wing: '', type: 'accessibleToilet', name: '独立卫生间' }
const via = { accessible: true, viaToilet: true, facilities: [toilet] }
const detour = plan(a, b, via)
assert.ok(detour.path.includes(d))
assert.ok(detour.meters > plan(a, b).meters)
assert.ok(detour.steps.some(step => step.stop === toilet.name))
for (const change of [{ status: 'unknown' }, { status: 'closed' }, { type: 'toilet' }, { wing, floors: [2] }]) {
  assert.ok(plan(a, b, { ...via, facilities: [{ ...toilet, ...change }] }).error)
}
assert.deepEqual(plan(a, b, { ...via, accessible: false }).path, [a, b])
assert.equal(plan(a, b, { ...via, facilities: [toilet, { ...toilet, name: '近处', point: near }] }).stop.facility.name, '近处')

// 管理员标记的出入口：普通导航比较可用出入口的整段路线，残章导航只使用确认可无障碍通行的出入口。
const northEntry = { id: 'north', type: 'entrance', name: '北侧出入口', wing: '甲楼', point: b, floors: [1], status: 'ok', accessible: true }
const southEntry = { ...northEntry, id: 'south', name: '南侧出入口', point: a }
const eastEntry = { ...northEntry, id: 'east', name: '东侧普通出入口', wing: '乙楼', point: c, accessible: false }
const interior = [117.121, 31.8208]
const entries = { origin: { wing: '甲楼' }, destination: { wing: '乙楼' }, facilities: [southEntry, northEntry, eastEntry] }
const ordinaryEntry = plan(interior, c, entries)
assert.deepEqual(ordinaryEntry.startPoint, b)
assert.deepEqual(ordinaryEntry.endPoint, c)
assert.deepEqual(ordinaryEntry.path, [b, c])
assert.deepEqual(ordinaryEntry.notes, ['起点出入口 · 北侧出入口', '终点出入口 · 东侧普通出入口'])
assert.ok(plan(interior, c, { ...entries, facilities: [southEntry, eastEntry] }).notes[0].includes('南侧出入口'))
const closedNorth = { ...northEntry, status: 'closed' }
const avoidClosed = plan(interior, c, { ...entries, facilities: [closedNorth, southEntry, eastEntry] })
assert.deepEqual(avoidClosed.startPoint, a)
assert.ok(!avoidClosed.notes.join().includes('北侧出入口'))
assert.ok(avoidClosed.notes.join().includes('南侧出入口'))
for (const status of ['closed', 'unknown']) {
  const result = plan(interior, c, { ...entries, facilities: [{ ...northEntry, status }, { ...southEntry, status }, eastEntry] })
  assert.match(result.error, /起点楼宇「甲楼」已标记的出入口均不可用/)
}
// 从列表明确选择某个出入口时尊重该选择，不被同楼的其他可用出入口替换。
const sameBuilding = { origin: { wing: '甲楼' }, destination: { wing: '甲楼' }, facilities: [northEntry, southEntry] }
assert.deepEqual(plan(interior, a, sameBuilding).endPoint, b)
const chosenSouth = plan(interior, a, { ...sameBuilding, destination: { wing: '甲楼', facilityId: 'south' } })
assert.deepEqual(chosenSouth.endPoint, a)
assert.equal(chosenSouth.notes.at(-1), '终点出入口 · 南侧出入口')
assert.match(plan(interior, c, { ...entries, destination: { wing: '乙楼', facilityId: 'east' }, facilities: [southEntry, { ...eastEntry, status: 'closed' }] }).error, /所选出入口「东侧普通出入口」当前不可用/)
// 没有出入口标记时保留原有的最近道路接入，不因普通导航改动而改变既有路线。
assert.deepEqual(plan(a, c).path, [a, b, c])

const accessibleEntry = { ...northEntry, name: '南侧无障碍出入口', wing, point: c }
const residualEntry = plan(a, b, { accessible: true, destination: { wing, level: 1 }, facilities: [accessibleEntry] })
assert.deepEqual(residualEntry.endPoint, c)
assert.ok(residualEntry.notes.some(note => note.includes('南侧无障碍出入口')))
assert.deepEqual(plan(b, a, { accessible: true, origin: { wing, level: 1 }, facilities: [accessibleEntry] }).startPoint, c)
const limitedEntry = { ...accessibleEntry, name: '带台阶的出入口', accessible: false }
const residualLimited = plan(a, b, { accessible: true, destination: { wing, level: 1 }, facilities: [limitedEntry] })
assert.deepEqual(residualLimited.endPoint, b)
assert.match(residualLimited.notes.join(), /没有已知可用的无障碍大门/)
assert.match(plan(a, b, { origin: { wing }, facilities: [limitedEntry] }).notes.join(), /带台阶的出入口/)
assert.match(plan(a, b, { accessible: true, destination: { wing, level: 1 }, facilities: [{ ...accessibleEntry, status: 'closed' }] }).error, /无障碍大门均不可用/)
console.log('无障碍选路测试通过，覆盖道路封闭、管理员标记出入口、普通/残章导航、电梯停层和途经无障碍厕所')
