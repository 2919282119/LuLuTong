// GeoJSON 坐标为 [经度, 纬度]。校区跨度约 1 km，用中心纬度的局部平面计算米制距离和投影。
const north = Math.PI * 6371000 / 180
const east = north * Math.cos(31.82 * Math.PI / 180)
const delta = (a, b) => [(b[0] - a[0]) * east, (b[1] - a[1]) * north]
export const distance = (a, b) => Math.hypot(...delta(a, b))

// 只限制校区路网的覆盖范围，给各校门留出少量点选余量。
export function inCampus([lon, lat]) {
  return lon >= 117.1191 && lon <= 117.1286 && lat >= 31.8177 && lat <= 31.8232
}

function projection(point, [a, b]) {
  const [x, y] = delta(a, point)
  const [dx, dy] = delta(a, b)
  const t = (dx * x + dy * y) / (dx * dx + dy * dy)
  if (t <= 0) return a
  if (t >= 1) return b
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
}

export function distanceToRing(point, ring) {
  if (inside(point, ring)) return 0
  return Math.min(...ring.slice(1).map((b, i) => distance(point, projection(point, [ring[i], b]))))
}

function side([x, y], [u, v], [a, b]) {
  return (u - x) * (b - y) - (v - y) * (a - x)
}

function crosses(a, b, ring) {
  for (let i = 1; i < ring.length; i++) {
    const c = ring[i - 1], d = ring[i]
    if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true
  }
  return false
}

export function inside([x, y], ring) {
  let result = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]
    const [bx, by] = ring[i]
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) result = !result
  }
  return result
}

// OSM 道路在路口共享顶点。将同坐标的点复用为同一节点，保留每段的实际形状。
function buildNetwork(features, buildings) {
  const nodes = new Map()
  const graph = new Map()
  const edges = []
  function node(point) {
    const id = point.join(',')
    if (!nodes.has(id)) {
      nodes.set(id, point)
      graph.set(point, [])
    }
    return nodes.get(id)
  }
  for (const { properties: p, geometry } of features) {
    if (p.kind !== 'road' || !['residential', 'service', 'footway', 'path', 'pedestrian'].includes(p.highway)) continue
    if (p.foot === 'no' || p.access === 'no' || p.wheelchair === 'no') continue
    const line = geometry.coordinates
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i]
      if (!inCampus(a) || !inCampus(b) || !distance(a, b)) continue
      // 底图中个别道路穿过食堂或公寓，未确认有通道前不采用。
      if (buildings.some(ring => crosses(a, b, ring) || inside(a, ring) || inside(b, ring))) continue
      const u = node(a), v = node(b)
      graph.get(u).push(v)
      graph.get(v).push(u)
      edges.push([u, v])
    }
  }

  // 北门外有孤立的短步道，吸附时只采用校内最大连通分量。
  const unseen = new Set(graph.keys())
  let main = new Set()
  while (unseen.size) {
    const component = new Set([unseen.values().next().value])
    for (const u of component) {
      unseen.delete(u)
      for (const v of graph.get(u)) component.add(v)
    }
    if (component.size > main.size) main = component
  }
  return { graph, edges: edges.filter(([u]) => main.has(u)) }
}

function snap(point, edges, barriers) {
  const candidates = edges.map(edge => {
    const at = projection(point, edge)
    return { at, edge, offset: distance(point, at) }
  }).sort((a, b) => a.offset - b.offset)
  // 楼内点允许接到本楼外侧，尽量避免跨过其他建筑或湖面。
  const obstacles = barriers.filter(ring => !inside(point, ring))
  return candidates.find(({ at }) => !obstacles.some(ring => crosses(point, at, ring))) || candidates[0]
}

export function roadOffset(features, point) {
  const rings = kind => features.filter(f => f.properties.kind === kind).map(f => f.geometry.coordinates[0])
  const buildings = rings('building')
  const { edges } = buildNetwork(features, buildings)
  return snap(point, edges, buildings.concat(rings('water')))?.offset ?? Infinity
}

function shortestPath(graph, start, end, blocked) {
  // 只封锁实际经过停用大门的区间，允许起终点位于大门同侧。
  const closed = (a, b) => blocked.some(point =>
    distance(a, b) > 0 && distance(point, projection(point, [a, b])) < 0.1)

  // 每次查询仅临时接入两个投影点，不修改共享路网。
  if (start.edge === end.edge && !closed(start.at, end.at)) return [start.at, end.at]
  const neighbors = new Map(graph)
  for (const { at, edge } of [start, end]) {
    if (edge.includes(at)) continue
    neighbors.set(at, edge)
    for (const u of edge) neighbors.set(u, [...neighbors.get(u), at])
  }
  const costs = new Map([[start.at, 0]])
  const previous = new Map()
  const pending = new Set([start.at])
  while (pending.size) {
    let u
    for (const v of pending) if (!u || costs.get(v) < costs.get(u)) u = v
    pending.delete(u)
    if (u === end.at) {
      const path = []
      for (let v = u; v; v = previous.get(v)) path.push(v)
      return path.reverse()
    }
    for (const v of neighbors.get(u)) {
      if (closed(u, v)) continue
      const next = costs.get(u) + distance(u, v)
      if (next >= (costs.get(v) ?? Infinity)) continue
      costs.set(v, next)
      previous.set(v, u)
      pending.add(v)
    }
  }
  return null
}

function directions(path) {
  const steps = []
  const compass = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
  let heading
  for (let i = 1; i < path.length; i++) {
    const [x, y] = delta(path[i - 1], path[i])
    const meters = Math.hypot(x, y)
    if (!meters) continue
    const angle = Math.atan2(x, y) * 180 / Math.PI
    const turn = (angle - heading + 540) % 360 - 180
    if (!steps.length || Math.abs(turn) >= 40) {
      const action = !steps.length ? '出发' : turn > 0 ? '右转' : '左转'
      const direction = compass[(Math.round(angle / 45) + 8) % 8]
      steps.push({ action, direction, meters: 0 })
      heading = angle
    }
    steps.at(-1).meters += meters
  }
  return steps
}

export function createCampusRouter(features) {
  const rings = kind => features.filter(f => f.properties.kind === kind).map(f => f.geometry.coordinates[0])
  const buildings = rings('building')
  const barriers = buildings.concat(rings('water'))
  const { graph, edges } = buildNetwork(features, buildings)
  const describe = f => f.note ? f.name + '（' + f.note + '）' : f.name
  const parts = features.filter(f => f.properties.kind === 'building' && f.properties.name)
  const onGround = f => Array.isArray(f.floors) && f.floors.includes(1)
  const generalDoor = f => f.type === 'gate' || f.type === 'entrance'
  const accessibleDoor = f => f.type === 'gate' || (f.type === 'entrance' && f.accessible === true)

  // 普通导航使用任意可用出入口（包括无障碍大门）；没有标记时保持原来的最近道路接入方式。
  function normalAccess(point, place, facilities, role) {
    const wing = place?.wing || parts.find(f => inside(point, f.geometry.coordinates[0]))?.properties.name
    if (!wing) return { doors: [{ point }] }
    const marked = facilities.filter(f => f.wing === wing && generalDoor(f) && onGround(f))
    const explicit = marked.find(f => f.id === place?.facilityId)
    if (explicit) {
      return explicit.status === 'ok'
        ? { doors: [{ point: explicit.point, door: explicit }] }
        : { error: `${role}所选出入口「${explicit.name}」当前不可用，请重新选择。` }
    }
    const usable = marked.filter(f => f.status === 'ok')
    if (!usable.length) {
      return marked.length
        ? { error: `${role}楼宇「${wing}」已标记的出入口均不可用，请检查出入口状态或重新选点。` }
        : { doors: [{ point }] }
    }
    return { doors: usable.map(f => ({ point: f.point, door: f })) }
  }

  function access(point, place, facilities, role) {
    const wing = place?.wing || parts.find(f => inside(point, f.geometry.coordinates[0]))?.properties.name
    const level = place?.level || 1
    const notes = []
    if (!wing) return { point, notes }
    const here = facilities.filter(f => f.wing === wing)
    const usable = type => here.filter(f => f.type === type && f.status === 'ok')
    const nearest = (list, target) => list.sort((a, b) => distance(a.point, target) - distance(b.point, target))[0]
    let lift
    if (level !== 1) {
      lift = nearest(usable('elevator').filter(f => f.floors.includes(1) && f.floors.includes(level)), point)
      if (!lift) notes.push(`${role}缺少已知可用的 1F 至 ${level}F 电梯，跨层通行待确认。`)
    }
    // 楼内不画虚构通道。只选确认可无障碍通行的出入口/大门，且优先靠近目标或目标电梯。
    const doors = here.filter(f => accessibleDoor(f) && onGround(f))
    const gate = nearest(doors.filter(f => f.status === 'ok'), lift?.point || point)
    if (gate) notes.push(`${role}入口 · ${describe(gate)}`)
    else notes.push(`${role}没有已知可用的无障碍大门，仅定位到楼外道路。`)
    if (lift) notes.push(`${role}电梯 · ${describe(lift)}（1F ↔ ${level}F）`)
    const closed = doors.length && doors.every(f => f.status === 'closed')
    return { point: gate?.point || point, notes, gate, lift, closed }
  }

  return function plan(from, to, options = {}) {
    if (!inCampus(from) || !inCampus(to)) return { error: '请在高新校区范围内选点。' }
    if (distance(from, to) < 0.5) return { error: '起点和终点重合，请重新选点。' }
    if (!edges.length) return { error: '当前没有可用的校内道路。' }
    const { accessible, origin, destination, viaToilet, facilities = [] } = options
    const notes = []
    const blocked = []
    let startPoint = from, endPoint = to
    if (accessible) {
      const a = access(from, origin, facilities, '起点')
      const b = access(to, destination, facilities, '终点')
      if (a.closed || b.closed) {
        return { error: (a.closed ? '起点' : '终点') + '已标注的一层无障碍大门均不可用，请确认其他入口或调整选点。' }
      }
      startPoint = a.point
      endPoint = b.point
      notes.push(...a.notes, ...b.notes)
      // 只有明确标注在道路上的大门可以封路。楼门、电梯和厕所不能阻断旁边的道路。
      for (const f of facilities) {
        if (f.type !== 'gate' || f.wing || f.status !== 'closed') continue
        const gate = snap(f.point, edges, barriers)
        if (gate.offset <= 8) blocked.push(gate.at)
      }
      if (blocked.length) notes.push(`已排除 ${blocked.length} 处标记为不可用的道路大门。`)
      if (!notes.length) notes.push('暂无适用于这段行程的出入口信息，按现有室外路网规划。')
    }
    let start, end, path
    if (accessible) {
      start = snap(startPoint, edges, barriers)
      end = snap(endPoint, edges, barriers)
      path = shortestPath(graph, start, end, blocked)
    } else {
      const a = normalAccess(from, origin, facilities, '起点')
      const b = normalAccess(to, destination, facilities, '终点')
      if (a.error || b.error) return { error: a.error || b.error }
      let best = null
      for (const fromDoor of a.doors) {
        const startCandidate = snap(fromDoor.point, edges, barriers)
        for (const toDoor of b.doors) {
          const endCandidate = snap(toDoor.point, edges, barriers)
          const candidate = shortestPath(graph, startCandidate, endCandidate, blocked)
          if (!candidate) continue
          const length = candidate.reduce((sum, p, i) => i ? sum + distance(candidate[i - 1], p) : 0, 0)
          const cost = length + startCandidate.offset + endCandidate.offset
          if (!best || cost < best.cost) best = { cost, path: candidate, start: startCandidate, end: endCandidate, fromDoor, toDoor }
        }
      }
      if (!best) return { error: '未找到可通行的连通道路，请检查出入口状态或调整选点。' }
      path = best.path
      start = best.start
      end = best.end
      startPoint = best.fromDoor.point
      endPoint = best.toDoor.point
      if (best.fromDoor.door) notes.push(`起点出入口 · ${describe(best.fromDoor.door)}`)
      if (best.toDoor.door) notes.push(`终点出入口 · ${describe(best.toDoor.door)}`)
    }
    if (!path) return { error: '未找到可通行的连通道路，请检查大门状态或调整选点。' }

    let stop
    if (accessible && viaToilet) {
      let best = Infinity
      for (const f of facilities) {
        if (f.type !== 'accessibleToilet' || f.status !== 'ok') continue
        const entry = access(f.point, { wing: f.wing, level: f.floors[0] }, facilities, '途经点')
        if (f.floors[0] !== 1 && !entry.lift) continue
        if (entry.closed) continue
        const at = snap(entry.point, edges, barriers)
        const first = shortestPath(graph, start, at, blocked)
        const last = shortestPath(graph, at, end, blocked)
        if (!first || !last) continue
        const candidate = first.concat(last.slice(1))
        const cost = candidate.reduce((sum, p, i) => i ? sum + distance(candidate[i - 1], p) : 0, 0) + 2 * at.offset
        if (cost >= best) continue
        best = cost
        path = candidate
        stop = { facility: f, point: entry.point, at: at.at, offset: at.offset, notes: entry.notes, index: first.length - 1 }
      }
      if (!stop) return { error: '未找到符合条件的可用无障碍厕所。请补充设施信息或取消途经要求。' }
      notes.push(`途经 · ${describe(stop.facility)} · ${stop.facility.floors[0]}F，距道路约 ${Math.round(stop.offset)} 米`, ...stop.notes)
    }
    const steps = stop
      ? [...directions(path.slice(0, stop.index + 1)), { stop: stop.facility.name, meters: 0 }, ...directions(path.slice(stop.index))]
      : directions(path)
    const meters = steps.reduce((sum, step) => sum + step.meters, 0)
    return { path, meters, steps, fromOffset: start.offset, toOffset: end.offset, startPoint, endPoint, notes, stop }
  }
}
