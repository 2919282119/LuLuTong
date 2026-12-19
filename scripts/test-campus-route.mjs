import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseFloors } from '../src/lib/campusFacilities.js'
import { createCampusRouter } from '../src/lib/campusRoute.js'

assert.deepEqual(parseFloors('4，1,2、4', 'elevator'), [1, 2, 4])
assert.equal(parseFloors('1', 'elevator'), null)
assert.equal(parseFloors('1,2', 'toilet'), null)
assert.equal(parseFloors('', 'gate'), null)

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
console.log('无障碍选路测试通过，覆盖道路封闭、出入口、电梯停层和途经无障碍厕所')
