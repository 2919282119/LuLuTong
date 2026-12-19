import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classroomBuildings } from '../src/data/classrooms.js'

const read = file => JSON.parse(readFileSync(new URL('../src/data/' + file, import.meta.url)))
const campus = read('gaoxin-campus.json')
const rooms = read('gaoxin-classrooms.geojson')
assert.equal(rooms.type, 'FeatureCollection')
assert.equal(new Set(rooms.features.map(f => f.id)).size, rooms.features.length)
assert.equal(rooms.features.filter(f => f.properties.kind === 'classroom').length, 50)

function inside([x, y], ring) {
  let result = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]
    const [bx, by] = ring[i]
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) result = !result
  }
  return result
}

const floors = new Set()
for (const { id, properties, geometry } of rooms.features) {
  const { building, wing, level } = properties
  floors.add(building + level + 'F')
  const outline = campus.features.find(f => f.properties.name === wing && f.properties.group === building)
  assert.ok(outline, id)
  assert.equal(geometry.type, 'Polygon')
  const [ring] = geometry.coordinates
  assert.deepEqual(ring[0], ring.at(-1))
  let area = 0
  for (let i = 1; i < ring.length; i++) {
    const [x, y] = ring[i - 1]
    const [u, v] = ring[i]
    area += x * v - y * u
    assert.ok(inside([x, y], outline.geometry.coordinates[0]), id + ' 超出' + wing)
  }
  assert.ok(area > 0, id)
}
assert.deepEqual(floors, new Set(classroomBuildings.flatMap(b => b.floors.map(f => b.key + f.label))))
console.log('教室 GeoJSON 校验通过，共', floors.size, '个楼层，', rooms.features.length, '个区域')
