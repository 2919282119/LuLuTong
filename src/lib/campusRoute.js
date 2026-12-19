// GeoJSON 坐标为 [经度, 纬度]。校区跨度约 1 km，用中心纬度的局部平面计算米制距离和投影。
const north = Math.PI * 6371000 / 180
const east = north * Math.cos(31.82 * Math.PI / 180)
const delta = (a, b) => [(b[0] - a[0]) * east, (b[1] - a[1]) * north]
const distance = (a, b) => Math.hypot(...delta(a, b))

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

function shortestPath(graph, start, end) {
  // 每次查询仅临时接入两个投影点，不修改共享路网。
  if (start.edge === end.edge) return [start.at, end.at]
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
  return function plan(from, to) {
    if (!inCampus(from) || !inCampus(to)) return { error: '请在高新校区范围内选点。' }
    if (distance(from, to) < 0.5) return { error: '起点和终点重合，请重新选点。' }
    if (!edges.length) return { error: '当前没有可用的校内道路。' }
    const start = snap(from, edges, barriers)
    const end = snap(to, edges, barriers)
    const path = shortestPath(graph, start, end)
    if (!path) return { error: '未找到连通的校内道路，请调整选点。' }
    const steps = directions(path)
    const meters = steps.reduce((sum, step) => sum + step.meters, 0)
    return { path, meters, steps, fromOffset: start.offset, toOffset: end.offset }
  }
}
