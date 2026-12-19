import { buildings, edges, facilityStatusLabel } from '../data/seed.js'

const center = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

export function buildingCenter(id) {
  const b = buildings.find((x) => x.id === id)
  return center(b)
}

export function edgeLength(edge) {
  const a = center(buildings.find((b) => b.id === edge.from))
  const b = center(buildings.find((b) => b.id === edge.to))
  return Math.round(Math.hypot(a.x - b.x, a.y - b.y))
}

export function blockedFacilities(edge, facilities) {
  return edge.facilityIds
    .map((id) => facilities.find((f) => f.id === id))
    .filter((f) => f && f.status !== 'ok')
}

function dijkstra(fromId, toId, blockedEdgeIds) {
  const dist = { [fromId]: 0 }
  const prev = {}
  const visited = new Set()
  while (true) {
    let cur = null
    for (const id of Object.keys(dist)) {
      if (!visited.has(id) && (cur === null || dist[id] < dist[cur])) cur = id
    }
    if (cur === null) break
    if (cur === toId) break
    visited.add(cur)
    for (const e of edges) {
      if (blockedEdgeIds.has(e.id)) continue
      let next = null
      if (e.from === cur) next = e.to
      else if (e.to === cur) next = e.from
      if (!next || visited.has(next)) continue
      const nd = dist[cur] + edgeLength(e)
      if (dist[next] === undefined || nd < dist[next]) {
        dist[next] = nd
        prev[next] = { node: cur, edge: e }
      }
    }
  }
  if (dist[toId] === undefined) return null
  const path = [toId]
  const edgeIds = []
  let cur = toId
  while (cur !== fromId) {
    const p = prev[cur]
    edgeIds.unshift(p.edge.id)
    path.unshift(p.node)
    cur = p.node
  }
  return { path, edgeIds, length: Math.round(dist[toId]) }
}

// 返回可达路线；detours 列出常规最短路线上被故障/占用阻断而绕开的路段
export function suggestRoute(fromId, toId, facilities) {
  if (fromId === toId) return { reachable: true, path: [fromId], edgeIds: [], length: 0, detours: [] }
  const blockedEdges = new Set(
    edges.filter((e) => blockedFacilities(e, facilities).length > 0).map((e) => e.id)
  )
  const best = dijkstra(fromId, toId, blockedEdges)
  if (!best) return { reachable: false, path: [], edgeIds: [], length: 0, detours: [] }

  const normal = dijkstra(fromId, toId, new Set())
  const detours = []
  if (normal) {
    for (const eid of normal.edgeIds) {
      if (!blockedEdges.has(eid)) continue
      const e = edges.find((x) => x.id === eid)
      for (const f of blockedFacilities(e, facilities)) {
        detours.push({
          road: e.name,
          facility: f.name,
          reason: facilityStatusLabel[f.status],
        })
      }
    }
  }
  return { reachable: true, ...best, detours }
}
