<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import { store } from '../store.js'
import { facilityLabel } from '../lib/campusFacilities.js'
import { createCampusRouter, inCampus, inside } from '../lib/campusRoute.js'
import campus from '../data/gaoxin-campus.json'

const props = defineProps({ map: { type: Object, required: true }, destination: Object, paused: Boolean })
const emit = defineEmits(['back', 'fit', 'facilities'])
const map = props.map
const plan = createCampusRouter(campus.features)
const toPoint = ({ lng, lat }) => [lng, lat]
const latLng = ([lng, lat]) => L.latLng(lat, lng)
const landmarks = [
  { name: '西门', point: [117.1192, 31.820614] },
  { name: '东门', point: [117.128487, 31.82017] },
  { name: '南门', point: [117.124013, 31.817812] },
  { name: '北门 1', point: [117.122675, 31.822649] },
  { name: '北门 2', point: [117.124911, 31.822633] },
  ...campus.features.filter(f => f.properties.kind === 'building' && f.properties.name).map(f => ({
    outline: f.geometry.coordinates[0], wing: f.properties.name,
    name: (f.properties.group === '学生公寓' ? '学生公寓 ' : '') + f.properties.name,
    point: toPoint(L.latLngBounds(f.geometry.coordinates[0].map(latLng)).getCenter()),
  })).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')),
]

const viaToilet = ref(false)
const points = ref([null, props.destination || null])
const picking = ref(0)
const warning = ref('')
const roles = ['起点', '终点']
const result = computed(() => {
  const [from, to] = points.value
  if (!from || !to) return null
  return plan(from.point, to.point, {
    origin: from, destination: to, accessible: store.accessibleRouting, viaToilet: viaToilet.value,
    facilities: store.campusFacilities,
  })
})
const hint = computed(() => {
  if (warning.value) return warning.value
  if (picking.value !== null) return '点击地图选择' + roles[picking.value]
  return result.value?.error ? '请查看路线提示' : '拖动起点或终点调整路线'
})
const lines = L.layerGroup()
const pins = L.layerGroup()
const arrows = L.layerGroup()

function pick(index) {
  warning.value = ''
  picking.value = index
  map.getContainer().focus({ preventScroll: true })
  map.getContainer().scrollIntoView({ block: 'center' })
}

function setPoint(index, point, place = {}) {
  if (!inCampus(point)) {
    warning.value = '超出校区范围，请在校内选点'
    return false
  }
  const building = landmarks.find(place => place.outline && inside(point, place.outline))
  const label = place.name || building?.name || point.map(n => n.toFixed(5)).join(', ')
  points.value[index] = {
    point, name: label, wing: place.wing || building?.wing, level: place.level || 1, facilityId: place.facilityId || place.id,
  }
  warning.value = ''
  picking.value = points.value[1 - index] ? null : 1 - index
  return true
}

function chooseLandmark(index, select) {
  const facility = store.campusFacilities.find(f => f.id === select.value)
  const place = facility ? { ...facility, level: facility.floors[0] } : landmarks[select.value]
  setPoint(index, place.point, place)
  select.value = ''
}

watch(() => props.destination, place => {
  if (place) setPoint(1, place.point, place)
})

// 设施作为起终点时，编辑后同步位置，删除或停用后要求重新选择。
watch(() => store.campusFacilities, list => {
  points.value.forEach((place, index) => {
    if (!place?.facilityId) return
    const f = list.find(f => f.id === place.facilityId)
    if (f?.status === 'ok') {
      points.value[index] = { ...place, name: f.name, point: f.point, wing: f.wing, level: f.floors[0] }
    } else {
      points.value[index] = null
      picking.value = index
      warning.value = roles[index] + '设施不可用，请重新选择'
    }
  })
}, { deep: true })

function mapClick(e) {
  if (props.paused || picking.value === null) return
  setPoint(picking.value, toPoint(e.latlng))
}

function mapKey(e) {
  if (!props.paused && e.key === 'Enter' && e.target === map.getContainer() && picking.value !== null) {
    e.preventDefault()
    const target = map.getSize().divideBy(2)
    if (window.innerWidth > 900) target.x -= 165
    setPoint(picking.value, toPoint(map.containerPointToLatLng(target)))
  }
}

function swap() {
  points.value = [points.value[1], points.value[0]]
  picking.value = points.value[0] ? (points.value[1] ? null : 1) : 0
  warning.value = ''
}

function clear() {
  points.value = [null, null]
  picking.value = 0
  warning.value = ''
  emit('fit')
}

function overview() {
  const bounds = L.latLngBounds(points.value.filter(Boolean).map(p => latLng(p.point)))
  for (const point of result.value?.path || []) bounds.extend(latLng(point))
  if (result.value?.path) {
    const { startPoint, endPoint, stop } = result.value
    for (const point of [startPoint, endPoint, stop?.point, stop?.facility.point]) {
      if (point) bounds.extend(latLng(point))
    }
  }
  if (bounds.isValid()) emit('fit', bounds)
}

function drawArrows() {
  arrows.clearLayers()
  const path = result.value?.path
  if (!path || props.paused) return
  const visible = map.getBounds().pad(0.1)
  let next = 45
  for (let i = 1; i < path.length; i++) {
    const a = map.project(latLng(path[i - 1]))
    const d = map.project(latLng(path[i])).subtract(a)
    const length = Math.hypot(d.x, d.y)
    while (next < length) {
      const position = map.unproject(a.add(d.multiplyBy(next / length)))
      next += 86
      if (!visible.contains(position)) continue
      const angle = Math.atan2(d.y, d.x)
      L.marker(position, {
        pane: 'routeLines', interactive: false, keyboard: false,
        icon: L.divIcon({
          className: 'route-arrow', iconSize: [10, 10],
          html: `<i style="transform:rotate(${angle}rad)"></i>`,
        }),
      }).addTo(arrows)
    }
    next -= length
  }
}

function drawRoute() {
  pins.clearLayers()
  lines.clearLayers()
  arrows.clearLayers()
  if (props.paused) return
  const route = result.value
  points.value.forEach((place, index) => {
    if (!place) return
    const marker = L.marker(latLng(place.point), {
      pane: 'routePins', draggable: true, title: roles[index] + ' · ' + place.name,
      icon: L.divIcon({
        className: 'route-pin ' + (index ? 'finish' : 'start'),
        iconSize: [32, 38], iconAnchor: [16, 38], html: '<b>' + roles[index][0] + '</b>',
      }),
    }).addTo(pins)
    marker.on('dragend', () => {
      if (!setPoint(index, toPoint(marker.getLatLng()))) marker.setLatLng(latLng(place.point))
    })
  })
  if (route?.path) {
    const path = route.path.map(latLng)
    const options = { interactive: false, pane: 'routeLines', smoothFactor: 0 }
    const links = [[route.startPoint, path[0]], [route.endPoint, path.at(-1)]]
    if (route.stop) links.push([route.stop.point, latLng(route.stop.at)])
    for (const [point, at] of links) {
      if (at.distanceTo(latLng(point)) < 0.5) continue
      L.polyline([latLng(point), at], {
        ...options, className: 'route-offset', color: '#51483d', weight: 3, dashArray: '4 6',
      }).addTo(lines)
    }
    if (route.meters > 0) {
      L.polyline(path, { ...options, color: 'white', weight: 10 }).addTo(lines)
      L.polyline(path, { ...options, className: 'route-path', color: '#1959be', weight: 6 }).addTo(lines)
    }
    if (route.stop) {
      L.circleMarker(latLng(route.stop.at), {
        ...options, radius: 7, color: '#15584e', weight: 3, fillColor: '#fff', fillOpacity: 1,
      }).addTo(lines)
    }
    overview()
  }
  drawArrows()
}

watch([points, result, () => props.paused], drawRoute, { deep: true })
onMounted(() => {
  for (const layer of [lines, arrows, pins]) layer.addTo(map)
  map.on('click', mapClick)
  map.on('moveend', drawArrows)
  map.getContainer().addEventListener('keydown', mapKey)
  drawRoute()
})
onBeforeUnmount(() => {
  map.off('click', mapClick)
  map.off('moveend', drawArrows)
  map.getContainer().removeEventListener('keydown', mapKey)
  for (const layer of [lines, arrows, pins]) layer.remove()
})
</script>

<template>
  <aside aria-label="校内导航">
    <Teleport v-if="!paused" :to="map.getContainer().parentElement">
      <div class="route-hint" role="status">{{ hint }}</div>
      <div v-if="picking !== null" class="crosshair" aria-hidden="true">＋</div>
    </Teleport>
    <header>
      <h3>校内导航</h3>
      <button class="text-btn" @click="emit('back')">返回楼宇</button>
    </header>
    <div class="modes" role="group" aria-label="导航模式">
      <button :aria-pressed="!store.accessibleRouting" @click="store.accessibleRouting = false">普通导航</button>
      <button :aria-pressed="store.accessibleRouting" @click="store.accessibleRouting = true">残章导航</button>
    </div>
    <div v-if="store.accessibleRouting" class="preferences">
      <p>只使用可用的无障碍出入口或大门、电梯，避开已停用的道路大门。</p>
      <label><input type="checkbox" v-model="viaToilet" />途经无障碍厕所</label>
    </div>
    <div class="places">
      <div v-for="(role, i) in roles" :key="role" class="place" :class="{ picking: picking === i }">
        <label>
          <b>{{ role }}</b>
          <select :aria-label="role + '地点'" value="" @change="chooseLandmark(i, $event.target)">
            <option disabled value="">{{ points[i]?.name || '选择地点' }}</option>
            <optgroup v-if="store.campusFacilities.length" label="校内设施">
              <option
                v-for="f in store.campusFacilities"
                :key="f.id"
                :value="f.id"
                :disabled="f.status !== 'ok' || (store.accessibleRouting && f.type === 'entrance' && !f.accessible)"
              >
                {{ facilityLabel(f) }}
              </option>
            </optgroup>
            <option v-for="(place, k) in landmarks" :key="place.name" :value="k">{{ place.name }}</option>
          </select>
        </label>
        <button :aria-label="'在地图上选择' + role" :aria-pressed="picking === i" @click="pick(i)">选点</button>
      </div>
    </div>
    <div class="actions">
      <button @click="swap" :disabled="!points[0] && !points[1]">⇅ 交换起终点</button>
      <button @click="clear">清空</button>
      <button class="manage" @click="emit('facilities')">设施管理 · {{ store.campusFacilities.length }} 处</button>
    </div>

    <div aria-live="polite">
      <p v-if="!result" class="instructions">依次点击地图，或从列表选择地点。也可以聚焦地图，用方向键移动，按回车选取十字中心。</p>
      <p v-else-if="result.error" class="instructions">{{ result.error }}</p>
      <template v-else>
        <div class="summary">
          <div>
            <small>沿路距离</small>
            <strong>约 {{ Math.round(result.meters) }} 米</strong>
          </div>
          <button @click="overview">查看全程</button>
        </div>
        <ul v-if="result.notes.length" class="access-notes">
          <li v-for="note in result.notes" :key="note">{{ note }}</li>
        </ul>
        <p v-if="result.fromOffset >= 0.5 || result.toOffset >= 0.5" class="offsets">
          起点接入位置距道路约 {{ Math.round(result.fromOffset) }} 米，终点接入位置约 {{ Math.round(result.toOffset) }} 米。虚线仅表示直线距离，不计入路线。
        </p>
        <ol v-if="result.steps.length" class="directions">
          <li v-for="(step, i) in result.steps" :key="i">
            <strong v-if="step.stop">途经 {{ step.stop }} 附近的道路</strong>
            <template v-else>{{ step.action }}，向{{ step.direction }}行进约 {{ Math.max(1, Math.round(step.meters)) }} 米</template>
          </li>
        </ol>
        <p v-else class="instructions">两点接入同一道路位置，无需沿路行进。</p>
      </template>
    </div>
    <p class="note">按已收录的室外道路规划。普通导航会接入已标记的可用出入口，残章导航只使用确认可无障碍通行的出入口或大门；楼内通行条件请以现场为准。</p>
  </aside>
</template>

<style scoped>
header, .place, label, .summary, .actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.modes { display: flex; padding: 4px; background: #eee8de; border-radius: 12px; margin-bottom: 12px; }
.modes button { flex: 1; background: transparent; border: none; color: #594c3e; }
.modes button[aria-pressed=true] { background: #125e51; color: white; }
.preferences, .access-notes { font-size: 13px; color: #184f44; margin-bottom: 12px; }
.preferences label { justify-content: flex-start; font-size: 15px; font-weight: bold; min-height: 40px; }
.preferences input { width: 19px; height: 19px; accent-color: #125e51; }
.actions .manage { color: #125e51; }
.access-notes { background: #e6f5ef; border-radius: 10px; padding: 10px 10px 10px 26px; overflow-wrap: anywhere; }
header { margin-bottom: 10px; }
h3 { font-size: 19px; }
button, select { cursor: pointer; font-size: 14px; }
button {
  color: #73412b;
  background: white;
  border: 1px solid #dacdc0;
  border-radius: 9px;
  min-height: 36px;
  padding: 4px 12px;
  font-weight: 600;
}
button:disabled { opacity: 0.5; cursor: default; }
button:hover:not(:disabled) { border-color: #984a2e; }
.text-btn { background: none; border: none; padding-right: 0; text-decoration: underline; }
.places { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.place {
  border: 1px solid var(--line);
  background: #fff;
  border-radius: 12px;
  padding: 7px 6px 7px 10px;
}
.place.picking { border-color: #1854a8; box-shadow: 0 0 0 1px #1854a8; }
.place.picking button { color: white; background: #1854a8; border-color: #1854a8; }
label { min-width: 0; flex: 1; }
label b { color: #116453; font-size: 14px; flex-shrink: 0; }
.place + .place b { color: #a54124; }
select {
  flex: 1;
  min-width: 0;
  border: none;
  background: white;
  text-overflow: ellipsis;
  height: 36px;
}
.actions { margin: 10px 0; flex-wrap: wrap; gap: 5px; }
.actions button { padding: 4px 6px; font-size: 13px; }
.actions button:first-child { flex: 1; }
.instructions, .offsets, .note { font-size: 13px; color: #625447; margin-top: 10px; }
.note { border-top: 1px dashed #dccdbf; padding-top: 10px; }
.summary { background: #eaf1fd; padding: 12px; border-radius: 12px; color: #133e81; }
.summary strong { display: block; font-size: 21px; }
.summary button { color: inherit; border-color: #b2c8e9; }
.directions { font-size: 14px; margin: 12px 0; padding-left: 25px; }
.directions li { padding: 4px 0; }
.directions li::marker { color: #1854a8; font-weight: bold; }
.route-hint {
  position: absolute;
  top: 14px;
  left: calc(50% - 165px);
  transform: translateX(-50%);
  pointer-events: none;
  z-index: 610;
  padding: 8px 14px;
  font-size: 14px;
  font-weight: 600;
  background: #173e72;
  color: white;
  border-radius: 12px;
  box-shadow: var(--shadow);
  width: max-content;
  max-width: calc(100% - 94px);
}
.crosshair {
  display: none;
  position: absolute;
  pointer-events: none;
  top: 50%;
  left: calc(50% - 165px);
  transform: translate(-50%, -50%);
  color: #133e81;
  font: bold 28px/1 sans-serif;
  text-shadow: 0 0 3px white;
}
:global(.gaoxin-map:focus-visible ~ .crosshair) { display: block; }
@media (max-width: 900px) {
  .crosshair { left: 50%; top: max(28vh, 180px); }
  .route-hint { left: 53%; font-size: 13px; }
}
</style>
