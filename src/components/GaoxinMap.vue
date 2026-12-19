<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import CampusNavigation from './CampusNavigation.vue'
import 'leaflet/dist/leaflet.css'
import { createClassroomLayer, roomsForFloor } from '../lib/classroomLayer.js'
import { buildings, facilityTypes } from '../data/seed.js'
import { store, addFacility, addCommunityMark } from '../store.js'
import PhotoPicker from './PhotoPicker.vue'
import campusGeo from '../data/gaoxin-campus.json'
import labelGeo from '../data/gaoxin-labels.json'
import {
  campusPlan,
  classroomBuildings,
  classroomByKey,
  floorSrc,
  planSrc,
} from '../data/classrooms.js'

const props = defineProps({ routing: Boolean })
const emit = defineEmits(['navigate'])
const ready = ref(false)
const destination = ref(null)

const CAMPUS_BOUNDS = [
  [31.8168, 117.118],
  [31.8236, 117.129],
]

const CATEGORY_LABEL = {
  teaching: '教学科研',
  dorm: '学生生活',
  dining: '餐饮',
  sports: '体育',
  admin: '行政服务',
  other: '校园建筑',
}

const CATEGORY_STYLE = {
  teaching: { color: '#c0704c', fillColor: '#f6ddca', fillOpacity: 0.9 },
  dorm: { color: '#b08a6c', fillColor: '#eadfd2', fillOpacity: 0.9 },
  dining: { color: '#b58a35', fillColor: '#f6e6bf', fillOpacity: 0.9 },
  sports: { color: '#5d8f60', fillColor: '#d9ead2', fillOpacity: 0.9 },
  admin: { color: '#8b7cae', fillColor: '#e8e2f4', fillOpacity: 0.9 },
  other: { color: '#b9aca0', fillColor: '#eee7de', fillOpacity: 0.85 },
}

const LABEL_OFFSETS = {
  '图书教育中心': [-8, 0],
  '信智大楼': [14, -8],
  '2号学科楼': [30, -12],
  '3号学科楼': [-22, 16],
  '师生活动中心': [-18, 14],
}
const KEY_LABEL_GROUPS = new Set([...Object.keys(LABEL_OFFSETS), '学生公寓', '学生食堂', '体育馆'])

const mapEl = ref(null)
const selectedGroup = ref(null)
const activeFloor = ref(0)
const activeRoom = ref(null)
const viewerMode = ref(null)
const viewerZoom = ref(1)
const closeBtn = ref(null)

let map = null
let buildingLayer = null
let classroomLayer = null
let allLabelLayer = null
let keyLabelLayer = null
let labelMode = null
let highlighted = []
let selectedPart = null
const layersByGroup = {}
const metaByGroup = {}

// ---------- 维修管理员：无障碍点位标注 ----------
const GLYPH = { ramp: '坡', elevator: '梯', restroom: '卫', lowWindow: '窗' }
const STATUS_COLOR = { ok: '#4e9a6b', fault: '#c94f3d', occupied: '#c98f1e' }

const isAdmin = computed(() => store.role === 'admin')
const facilityName = ref('')
const facilityType = ref('')
const marking = ref(false)
const pendingLatLng = ref(null)
const facilityMsg = ref('')
let facilityLayer = null
let pendingMarker = null
let facilityMsgTimer = null

function groupToBuildingId(group) {
  return buildings.find((b) => b.name === group)?.id || null
}

// 当前选中楼宇+楼层的点位标记（所有角色可见；管理员录入后其他角色切回即可看到）
function renderFacilityMarkers() {
  if (!map || !facilityLayer) return
  facilityLayer.clearLayers()
  const key = selectedGroup.value
  const floor = activeFloorData.value?.label
  if (!key || !floor) return
  const bid = groupToBuildingId(key)
  for (const f of store.facilities) {
    if (f.buildingId !== bid || f.floor !== floor || f.lat == null || f.lng == null) continue
    L.marker([f.lat, f.lng], {
      keyboard: false,
      icon: L.divIcon({
        className: 'facility-marker',
        html: `<span class="facility-dot" style="background:${STATUS_COLOR[f.status] || '#4e9a6b'}">${GLYPH[f.type] || '点'}</span>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      }),
    })
      .bindTooltip(`${f.name} · ${f.floor}`, { direction: 'top' })
      .addTo(facilityLayer)
  }
}

function renderPendingMarker() {
  if (!map) return
  if (pendingMarker) {
    map.removeLayer(pendingMarker)
    pendingMarker = null
  }
  if (!pendingLatLng.value) return
  pendingMarker = L.marker([pendingLatLng.value.lat, pendingLatLng.value.lng], {
    keyboard: false,
    icon: L.divIcon({
      className: 'facility-marker is-pending',
      html: `<span class="facility-dot pending">${GLYPH[facilityType.value] || '＋'}</span>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    }),
  }).addTo(map)
}

function clearFacilityPending() {
  pendingLatLng.value = null
  marking.value = false
  map?.getContainer().classList.remove('is-marking')
  renderPendingMarker()
}

function toggleMarking() {
  if (marking.value) {
    clearFacilityPending()
    return
  }
  if (!isAdmin.value || !activeFloorData.value) return
  marking.value = true
  map.getContainer().classList.add('is-marking')
  facilityMsg.value = '在楼层图上点击要标注的位置'
}

function onFacilityMapClick(e) {
  if (!marking.value) return
  pendingLatLng.value = { lat: e.latlng.lat, lng: e.latlng.lng }
  renderPendingMarker()
  facilityMsg.value = '已选点，可再次点击地图调整位置'
}

const canConfirmFacility = computed(
  () =>
    isAdmin.value &&
    !!facilityName.value.trim() &&
    !!facilityType.value &&
    !!pendingLatLng.value &&
    !!activeFloorData.value
)

function confirmFacility() {
  if (!canConfirmFacility.value) return
  const bid = groupToBuildingId(selectedGroup.value)
  if (!bid) return
  const f = addFacility({
    name: facilityName.value.trim(),
    type: facilityType.value,
    buildingId: bid,
    floor: activeFloorData.value.label,
    lat: pendingLatLng.value.lat,
    lng: pendingLatLng.value.lng,
  })
  facilityName.value = ''
  facilityType.value = ''
  clearFacilityPending()
  clearTimeout(facilityMsgTimer)
  facilityMsg.value = `已录入点位：${f.name}（${f.floor}）`
  facilityMsgTimer = setTimeout(() => (facilityMsg.value = ''), 4000)
  renderFacilityMarkers()
}

watch(
  () => store.facilities,
  () => renderFacilityMarkers(),
  { deep: true }
)
watch(isAdmin, (admin) => {
  if (!admin) clearFacilityPending()
  renderFacilityMarkers()
})

// ---------- 残障人士/志愿者：地图体验标记（友好/不友好 + 打分 + 拍照，独立于无障碍点位） ----------
const MARK_STYLE = {
  friendly: { glyph: '友', label: '友好', color: '#2f8f8a' },
  unfriendly: { glyph: '差', label: '不友好', color: '#b3452f' },
}
const canMark = computed(() => store.role === 'disabled' || store.role === 'volunteer')
const markOpen = ref(false)
const markPos = ref(null)
const markKind = ref('friendly')
const markScore = ref(3)
const markNote = ref('')
const markPhoto = ref(null)
const markMsg = ref('')
let communityLayer = null
let pendingCommunityMarker = null
let markMsgTimer = null

function buildCommunityPopup(m) {
  const st = MARK_STYLE[m.kind] || MARK_STYLE.friendly
  const el = document.createElement('div')
  el.className = 'community-popup'
  const title = document.createElement('strong')
  title.textContent = `${st.label} · ${m.score} 分`
  el.appendChild(title)
  if (m.note) {
    const p = document.createElement('p')
    p.textContent = m.note
    el.appendChild(p)
  }
  if (m.photo) {
    const img = document.createElement('img')
    img.src = m.photo
    img.alt = '体验照片'
    el.appendChild(img)
  }
  return el
}

function renderCommunityMarks() {
  if (!map || !communityLayer) return
  communityLayer.clearLayers()
  for (const m of store.communityMarks) {
    const st = MARK_STYLE[m.kind] || MARK_STYLE.friendly
    L.marker([m.lat, m.lng], {
      keyboard: false,
      icon: L.divIcon({
        className: 'community-marker',
        html: `<span class="community-dot" style="background:${st.color}">${st.glyph}</span>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      }),
    })
      .bindPopup(buildCommunityPopup(m))
      .addTo(communityLayer)
  }
}

function renderPendingCommunityMarker() {
  if (!map) return
  if (pendingCommunityMarker) {
    map.removeLayer(pendingCommunityMarker)
    pendingCommunityMarker = null
  }
  if (!markPos.value) return
  const st = MARK_STYLE[markKind.value] || MARK_STYLE.friendly
  pendingCommunityMarker = L.marker([markPos.value.lat, markPos.value.lng], {
    keyboard: false,
    icon: L.divIcon({
      className: 'community-marker is-pending',
      html: `<span class="community-dot pending" style="background:${st.color}">${st.glyph}</span>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    }),
  }).addTo(map)
}

function startCommunityMark() {
  if (!canMark.value || props.routing) return
  clearFacilityPending()
  markOpen.value = true
  markPos.value = null
  markKind.value = 'friendly'
  markScore.value = 3
  markNote.value = ''
  markPhoto.value = null
  markMsg.value = '在地图上点击要标记的位置'
  map.getContainer().classList.add('is-marking')
}

function cancelCommunityMark() {
  markOpen.value = false
  markPos.value = null
  markPhoto.value = null
  markNote.value = ''
  markMsg.value = ''
  map?.getContainer().classList.remove('is-marking')
  renderPendingCommunityMarker()
}

function submitCommunityMark() {
  if (!canMark.value || !markPos.value) return
  addCommunityMark({
    kind: markKind.value,
    score: markScore.value,
    note: markNote.value,
    photo: markPhoto.value,
    lat: markPos.value.lat,
    lng: markPos.value.lng,
  })
  cancelCommunityMark()
  renderCommunityMarks()
  clearTimeout(markMsgTimer)
  markMsg.value = '已添加体验标记，感谢反馈'
  markMsgTimer = setTimeout(() => (markMsg.value = ''), 3000)
}

// 地图点击分发：管理员点位标注 / 体验标记选点
function onMapClick(e) {
  if (marking.value) {
    onFacilityMapClick(e)
    return
  }
  if (markOpen.value) {
    markPos.value = { lat: e.latlng.lat, lng: e.latlng.lng }
    renderPendingCommunityMarker()
    markMsg.value = '已选点，可再次点击地图调整位置'
  }
}

watch(markKind, renderPendingCommunityMarker)
watch(canMark, (v) => {
  if (!v && markOpen.value) cancelCommunityMark()
})
watch(
  () => store.communityMarks,
  () => renderCommunityMarks(),
  { deep: true }
)

const selected = computed(() => {
  const key = selectedGroup.value
  if (!key) return null
  const room = classroomByKey[key]
  const meta = metaByGroup[key] || {}
  return {
    key,
    name: key,
    category: room?.category || CATEGORY_LABEL[meta.category] || '校园楼宇',
    floors: room?.floors || [],
  }
})

const activeFloorData = computed(() => selected.value?.floors[activeFloor.value] || null)
const activeFloorSrc = computed(() => (activeFloorData.value ? floorSrc(activeFloorData.value) : ''))
const floorRooms = computed(() => roomsForFloor(selectedGroup.value, activeFloorData.value?.label))
const classrooms = computed(() => floorRooms.value.filter(f => f.properties.kind === 'classroom'))
const roomName = computed(() => floorRooms.value.find(f => f.id === activeRoom.value)?.properties.name)

const viewerTitle = computed(() => {
  if (viewerMode.value === 'plan') return campusPlan.title
  if (!selected.value || !activeFloorData.value) return ''
  return `${selected.value.name} · ${activeFloorData.value.label} 教室平面图`
})

const viewerSrc = computed(() => {
  if (viewerMode.value === 'plan') return planSrc()
  if (viewerMode.value === 'floor') return activeFloorSrc.value
  return ''
})

function styleFor(feature) {
  const p = feature.properties
  if (p.kind === 'building') {
    const base = CATEGORY_STYLE[p.category] || CATEGORY_STYLE.other
    return { ...base, weight: p.classroom ? 2 : 1.4, opacity: 0.95 }
  }
  if (p.kind === 'water') return { color: '#7fb0cf', fillColor: '#b7d7ea', fillOpacity: 0.9, weight: 1 }
  if (p.kind === 'pitch') return { color: '#9dbf88', fillColor: '#cfe2bd', fillOpacity: 0.85, weight: 1 }
  if (p.kind === 'grass') return { color: '#d5e2ca', fillColor: '#e9f0e2', fillOpacity: 0.7, weight: 0.5 }
  return { color: '#b9aca0', weight: 1 }
}

function styleForRoad(feature) {
  const h = feature.properties.highway
  if (h === 'footway' || h === 'path' || h === 'steps' || h === 'pedestrian') {
    return { color: '#a98f7c', weight: 1.2, opacity: 0.7, dashArray: '4 5' }
  }
  return { color: '#d0c1b1', weight: 2, opacity: 0.85 }
}

function fitView(bounds, maxZoom, padding = 24) {
  const wide = window.innerWidth > 900
  map.stop()
  map.fitBounds(bounds, {
    paddingTopLeft: [padding, props.routing ? 105 : 75],
    paddingBottomRight: [padding + (wide ? 330 : 0), wide ? 65 : 24],
    maxZoom,
    animate: false,
  })
  if (!wide && !viewerMode.value) {
    // 手机上选房间时，地图可能已滚到固定顶栏下面。
    const header = document.querySelector('.app-header')?.getBoundingClientRect().bottom || 0
    const rect = mapEl.value.getBoundingClientRect()
    if (rect.top < header || rect.bottom > window.innerHeight) {
      window.scrollBy(0, rect.top - header - 6)
    }
  }
}

function startNavigation() {
  destination.value = null
  if (selected.value) {
    const room = floorRooms.value.find(f => f.id === activeRoom.value)
    // 多栋楼共用一个分组标签，导航应落在实际选中的楼栋内。
    const wing = floorRooms.value[0]?.properties.wing
    const part = selectedPart || highlighted.find(l => l.feature.properties.name === wing) || highlighted[0]
    const center = room ? L.geoJSON(room).getBounds().getCenter() : part.getCenter()
    const name = roomName.value || part.feature.properties.name || selected.value.name
    destination.value = { name, point: [center.lng, center.lat] }
  }
  emit('navigate', 'route')
}

watch(() => props.routing, routing => {
  if (!routing) destination.value = null
  cancelCommunityMark()
  resetView()
})

function fitRoute(bounds) {
  if (bounds) fitView(bounds, 21, window.innerWidth > 900 ? 50 : 28)
  else resetView()
}

function selectGroup(name, part = null) {
  if (!name) return
  selectedPart = part
  if (selectedGroup.value !== name) activeFloor.value = 0
  selectedGroup.value = name
  highlighted.forEach(layer => buildingLayer.resetStyle(layer))
  highlighted = layersByGroup[name] || []
  highlighted.forEach(layer => {
    layer.closeTooltip()
    layer.setStyle({
      color: '#a9573a', weight: 2, fillOpacity: 1,
      fillColor: selected.value.floors.length ? '#fff7ec' : '#f6ddca',
    })
    layer.bringToFront()
  })
  selectFloor(activeFloor.value)
}

function selectFloor(index) {
  if (index !== activeFloor.value) selectedPart = null
  activeFloor.value = index
  activeRoom.value = null
  clearFacilityPending()
  classroomLayer.show(floorRooms.value)
  fitFloor()
  updateLabels()
  renderFacilityMarkers()
}

function fitFloor() {
  const wings = new Set(floorRooms.value.map(room => room.properties.wing))
  const parts = highlighted.filter(layer => wings.has(layer.feature.properties.name))
  if (parts.length === 1) {
    // 保留完整楼翼作参照，尤其是只有一间教室的楼层。
    fitView(parts[0].getBounds(), 21.5)
  } else if (parts.length > 1) {
    fitView(classroomLayer.getBounds(), 21.5, 14)
  } else if (highlighted.length) {
    fitView(L.featureGroup(highlighted).getBounds(), 18)
  }
}

function selectRoom(id) {
  if (marking.value || markOpen.value) return
  activeRoom.value = activeRoom.value === id ? null : id
  const bounds = classroomLayer.focus(activeRoom.value)
  if (activeRoom.value) fitView(bounds, 22)
  else fitFloor()
}

function resetView() {
  if (!map) return
  selectedGroup.value = null
  selectedPart = null
  activeFloor.value = 0
  activeRoom.value = null
  highlighted.forEach(layer => buildingLayer.resetStyle(layer))
  highlighted = []
  classroomLayer.show([])
  if (props.routing) fitView([[31.8178, 117.1192], [31.8231, 117.1285]], 17)
  else fitView(CAMPUS_BOUNDS, 17)
  updateLabels()
  renderFacilityMarkers()
}

function openFloorViewer() {
  if (!activeFloorSrc.value) return
  viewerMode.value = 'floor'
  viewerZoom.value = 1
  nextTick(() => closeBtn.value?.focus())
}

function openPlanViewer() {
  viewerMode.value = 'plan'
  viewerZoom.value = 1
  nextTick(() => closeBtn.value?.focus())
}

function closeViewer() {
  viewerMode.value = null
}

function zoomViewer(delta) {
  const next = Math.round((viewerZoom.value + delta) * 100) / 100
  viewerZoom.value = Math.min(3, Math.max(0.5, next))
}

function onKeydown(e) {
  if (e.key === 'Escape' && viewerMode.value) closeViewer()
}

function onEachBuilding(feature, layer) {
  const p = feature.properties
  if (!p.group) return
  ;(layersByGroup[p.group] ||= []).push(layer)
  metaByGroup[p.group] ||= p

  layer.bindTooltip(p.group, {
    sticky: true,
    direction: 'top',
    className: 'building-tooltip',
  })
  layer.on('click', () => {
    if (marking.value || markOpen.value) return
    if (!props.routing) selectGroup(p.group, layer)
  })
  layer.on('tooltipopen', () => {
    if (props.routing || (selectedGroup.value === p.group && activeFloorData.value)) layer.closeTooltip()
  })
  layer.on('mouseover', () => {
    if (selectedGroup.value !== p.group) {
      layer.setStyle({ weight: 2.6, fillOpacity: 0.98 })
    }
  })
  layer.on('mouseout', () => {
    if (selectedGroup.value !== p.group) buildingLayer.resetStyle(layer)
  })
}

function makeLabelMarker(feature) {
  const p = feature.properties
  const [lon, lat] = feature.geometry.coordinates
  const badge = p.classroom ? '<em>教室</em>' : ''
  const [ox, oy] = LABEL_OFFSETS[p.name] || [0, 0]
  const marker = L.marker([lat, lon], {
    title: p.name,
    interactive: p.classroom,
    keyboard: false,
    icon: L.divIcon({
      className: 'bldg-label-host',
      html: `<span class="bldg-label${p.classroom ? ' has-class' : ''}" style="--ox:${ox}px;--oy:${oy}px" aria-hidden="true">${p.name}${badge}</span>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    }),
  })
  if (p.classroom) {
    marker.on('click', () => {
      if (marking.value || markOpen.value) return
      if (!props.routing) selectGroup(p.name)
    })
  }
  return marker
}

function buildLabels() {
  if (!map) return
  allLabelLayer = L.layerGroup(labelGeo.features.map(makeLabelMarker))
  keyLabelLayer = L.layerGroup(
    labelGeo.features.filter((f) => KEY_LABEL_GROUPS.has(f.properties.name)).map(makeLabelMarker)
  )
  updateLabels()
}

function setLabelMode(mode) {
  if (!map || labelMode === mode) return
  if (labelMode === 'all') map.removeLayer(allLabelLayer)
  if (labelMode === 'key') map.removeLayer(keyLabelLayer)
  labelMode = mode
  if (mode === 'all') allLabelLayer.addTo(map)
  if (mode === 'key') keyLabelLayer.addTo(map)
}

function updateLabels() {
  if (!map || !allLabelLayer) return
  const zoom = map.getZoom()
  setLabelMode(zoom >= 17 ? 'all' : 'key')
  const labels = labelMode === 'all' ? allLabelLayer : keyLabelLayer
  labels.eachLayer(marker => {
    const hide = props.routing
      ? zoom < 16 && ['师生活动中心', '学生食堂', '3号学科楼'].includes(marker.options.title)
      : zoom >= 18 && activeFloorData.value && marker.options.title === selectedGroup.value
    marker.getElement().style.visibility = hide ? 'hidden' : ''
  })
}

onMounted(() => {
  map = L.map(mapEl.value, {
    center: [31.8204, 117.1238],
    zoom: 16,
    minZoom: 15,
    maxZoom: 23,
    zoomSnap: 0.25,
    zoomControl: false,
    attributionControl: true,
  })

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxNativeZoom: 19,
    maxZoom: 23,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> 贡献者',
  }).addTo(map)

  L.control.zoom({ position: 'topleft', zoomInTitle: '放大', zoomOutTitle: '缩小' }).addTo(map)
  map.createPane('routeLines').style.zIndex = '610'
  map.createPane('routePins').style.zIndex = '620'

  const contextFeatures = campusGeo.features.filter((f) =>
    ['water', 'pitch', 'grass'].includes(f.properties.kind)
  )
  const roadFeatures = campusGeo.features.filter((f) => f.properties.kind === 'road')
  const buildingFeatures = campusGeo.features.filter((f) => f.properties.kind === 'building')

  L.geoJSON({ type: 'FeatureCollection', features: contextFeatures }, {
    style: styleFor,
    interactive: false,
  }).addTo(map)

  L.geoJSON({ type: 'FeatureCollection', features: roadFeatures }, {
    style: styleForRoad,
    interactive: false,
  }).addTo(map)

  buildingLayer = L.geoJSON({ type: 'FeatureCollection', features: buildingFeatures }, {
    style: styleFor,
    onEachFeature: onEachBuilding,
  }).addTo(map)

  classroomLayer = createClassroomLayer(map, selectRoom)
  facilityLayer = L.layerGroup().addTo(map)
  communityLayer = L.layerGroup().addTo(map)
  map.on('click', onMapClick)
  buildLabels()
  renderCommunityMarks()
  map.on('zoomend', updateLabels)

  window.addEventListener('keydown', onKeydown)
  nextTick(() => {
    if (!map) return
    map.invalidateSize()
    resetView()
    ready.value = true
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  clearTimeout(facilityMsgTimer)
  clearTimeout(markMsgTimer)
  if (map) {
    map.remove()
    map = null
  }
})
</script>

<template>
  <div class="gaoxin-map-wrap" :class="{ routing }">
    <div ref="mapEl" class="gaoxin-map" aria-label="中国科学技术大学高新校区地图"></div>

    <CampusNavigation
      v-if="routing && ready"
      class="map-side"
      :map="map"
      :destination="destination"
      @fit="fitRoute"
      @back="emit('navigate', 'map')"
    />
    <aside v-if="!routing" class="map-side" aria-label="教室地图">
      <div class="side-head">
        <div>
          <h3>高新校区</h3>
          <p>选择楼宇查看教室分布</p>
        </div>
        <button class="btn btn-ghost btn-sm" @click="resetView">复位</button>
      </div>

      <button class="nav-btn" @click="startNavigation">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M3 10 21 3l-7 18-3-8z" stroke-linejoin="round" />
        </svg>
        {{ selected ? '导航到' + (roomName || selected.name) : '校内导航' }}
      </button>
      <div class="quick-list">
        <button
          v-for="b in classroomBuildings"
          :key="b.key"
          class="quick-chip"
          :class="{ active: selectedGroup === b.key }"
          :aria-pressed="selectedGroup === b.key"
          @click="selectGroup(b.key)"
        >
          {{ b.name }}
        </button>
      </div>

      <div v-if="selected" class="selected-card">
        <div class="selected-head">
          <div>
            <strong>{{ selected.name }}</strong>
            <span class="selected-cat">{{ selected.category }}</span>
          </div>
          <span v-if="selected.floors.length" class="floor-count">
            {{ activeFloorData.label }} · {{ classrooms.length }} 间教室
          </span>
        </div>

        <template v-if="selected.floors.length">
          <div class="floor-tabs" role="group" aria-label="楼层选择">
            <button
              v-for="(f, i) in selected.floors"
              :key="f.label"
              class="floor-tab"
              :class="{ active: i === activeFloor }"
              :aria-pressed="i === activeFloor"
              @click="selectFloor(i)"
            >
              {{ f.label }}
            </button>
            <button class="original-link" @click="openFloorViewer">对照原图</button>
          </div>

          <div class="room-head" aria-live="polite">
            <strong>{{ roomName || activeFloorData.label + ' 教室' }}</strong>
            <button v-if="activeRoom" class="original-link" @click="selectRoom(null)">查看整层</button>
            <span v-else>选择房间放大</span>
          </div>
          <div class="room-list" role="group" :aria-label="selected.name + activeFloorData.label + ' 房间'">
            <button
              v-for="room in floorRooms"
              :key="room.id"
              :aria-pressed="activeRoom === room.id"
              @click="selectRoom(room.id)"
            >
              {{ room.properties.name }}
            </button>
          </div>
        </template>

        <p v-else class="no-floor">该楼暂未收录教室平面图，可在下方查看校园总平面图。</p>

        <div v-if="isAdmin && activeFloorData" class="facility-form">
          <div class="facility-head">
            <strong>录入无障碍点位</strong>
            <span>{{ selected.name }} · {{ activeFloorData.label }}</span>
          </div>
          <input
            v-model="facilityName"
            class="facility-input"
            placeholder="如：图书教育中心2F无障碍卫生间"
          />
          <div class="facility-row">
            <select v-model="facilityType" class="facility-select">
              <option value="" disabled>点位类型</option>
              <option v-for="(label, t) in facilityTypes" :key="t" :value="t">{{ label }}</option>
            </select>
            <button
              type="button"
              class="btn btn-ghost btn-sm facility-mark-btn"
              :class="{ 'is-marking': marking }"
              @click="toggleMarking"
            >
              {{ marking ? '取消选点' : pendingLatLng ? '重新选点' : '在地图上选点' }}
            </button>
          </div>
          <p v-if="facilityMsg" class="facility-msg">{{ facilityMsg }}</p>
          <button
            type="button"
            class="btn btn-primary btn-sm facility-confirm"
            :disabled="!canConfirmFacility"
            @click="confirmFacility"
          >
            确认录入
          </button>
        </div>
      </div>

      <p v-else class="side-hint">
        已收录 5 栋楼的 50 间教室。选择楼宇后可切换楼层，点击教室编号可放大查看。
      </p>

      <div v-if="canMark" class="community-panel">
        <div class="community-head">
          <strong>体验标记</strong>
          <span>标注对残障人士友好 / 不友好的地点</span>
        </div>
        <button
          v-if="!markOpen"
          type="button"
          class="btn btn-ghost btn-sm community-start"
          @click="startCommunityMark"
        >
          在地图上标记体验点
        </button>
        <template v-else>
          <div class="mark-row">
            <button
              type="button"
              class="mark-choice"
              :class="{ active: markKind === 'friendly' }"
              @click="markKind = 'friendly'"
            >
              友好
            </button>
            <button
              type="button"
              class="mark-choice bad"
              :class="{ active: markKind === 'unfriendly' }"
              @click="markKind = 'unfriendly'"
            >
              不友好
            </button>
          </div>
          <div class="mark-row" role="group" aria-label="打分">
            <button
              v-for="n in 5"
              :key="n"
              type="button"
              class="mark-score"
              :class="{ active: markScore === n }"
              @click="markScore = n"
            >
              {{ n }}
            </button>
            <span class="mark-score-label">分</span>
          </div>
          <input
            v-model="markNote"
            class="facility-input"
            placeholder="补充说明（可选），如：门口有台阶"
          />
          <PhotoPicker v-model="markPhoto" />
          <div class="mark-actions">
            <button
              type="button"
              class="btn btn-primary btn-sm grow"
              :disabled="!markPos"
              @click="submitCommunityMark"
            >
              提交标记
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="cancelCommunityMark">取消</button>
          </div>
        </template>
        <p v-if="markMsg" class="facility-msg">{{ markMsg }}</p>
      </div>

      <button class="plan-btn" type="button" @click="openPlanViewer">
        查看校园总平面图
      </button>

      <p class="map-source">
        地图数据 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>
        贡献者 · 教室示意图 © <a href="https://www.teach.ustc.edu.cn/service/svc-resource/12388.html" target="_blank" rel="noopener">中国科学技术大学教务处</a>
      </p>
    </aside>

    <div v-if="routing" class="map-legend" aria-label="路线图例">
      <span><i class="line route"></i>沿路路线</span>
      <span><i class="line offset"></i>距道路的直线距离</span>
    </div>
    <div v-else-if="activeFloorData" class="map-legend indoor-legend" aria-label="楼层图例">
      <strong>{{ selected.name }} · {{ activeFloorData.label }}</strong>
      <span><i class="dot classroom"></i>教室</span>
      <span v-if="floorRooms.length > classrooms.length"><i class="dot staffroom"></i>教师休息室</span>
    </div>
    <div v-else class="map-legend" aria-label="图例">
      <span><i class="dot teaching"></i>教学科研</span>
      <span><i class="dot dorm"></i>学生生活</span>
      <span><i class="dot dining"></i>餐饮</span>
      <span><i class="dot sports"></i>体育</span>
      <span><i class="line water"></i>水域</span>
      <span><i class="line path"></i>步行道</span>
    </div>

    <div v-if="viewerMode" class="viewer-mask" @click.self="closeViewer">
      <div class="viewer" role="dialog" aria-modal="true" :aria-label="viewerTitle">
        <header class="viewer-head">
          <div>
            <h3>{{ viewerTitle }}</h3>
            <p v-if="viewerMode === 'floor' && selected">
              {{ selected.name }} · 来源于教务处教室示意图
            </p>
            <p v-else>来源于教务处《高新区各教学楼宇位置图》</p>
          </div>
          <div class="viewer-actions">
            <button type="button" aria-label="缩小" @click="zoomViewer(-0.25)">−</button>
            <span class="viewer-zoom">{{ Math.round(viewerZoom * 100) }}%</span>
            <button type="button" aria-label="放大" @click="zoomViewer(0.25)">＋</button>
            <button type="button" aria-label="恢复原始比例" @click="viewerZoom = 1">1:1</button>
            <a :href="viewerSrc" target="_blank" rel="noopener">新窗口</a>
            <button ref="closeBtn" type="button" class="viewer-close" aria-label="关闭" @click="closeViewer">×</button>
          </div>
        </header>

        <div v-if="viewerMode === 'floor' && selected && selected.floors.length > 1" class="viewer-floors">
          <button
            v-for="(f, i) in selected.floors"
            :key="f.label"
            class="floor-tab"
            :class="{ active: i === activeFloor }"
            @click="selectFloor(i)"
          >
            {{ f.label }}
          </button>
        </div>

        <div class="viewer-body">
          <img :src="viewerSrc" :alt="viewerTitle" :style="{ width: `${viewerZoom * 100}%` }" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gaoxin-map-wrap {
  position: relative;
  height: 660px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
  background: #eef3ea;
}

.gaoxin-map {
  background: #f7f5eb;
  position: absolute;
  inset: 0;
  z-index: 0;
}

.gaoxin-map.is-marking {
  cursor: crosshair;
}

.facility-form {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.facility-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 13.5px;
}

.facility-head span {
  color: var(--muted);
  font-size: 12px;
}

.facility-input,
.facility-select {
  width: 100%;
  border: 1.5px solid var(--line);
  border-radius: 10px;
  padding: 7px 10px;
  font-size: 13.5px;
  background: #fffdfb;
  outline: none;
}

.facility-row {
  display: flex;
  gap: 8px;
}

.facility-row .facility-select {
  flex: 1;
  min-width: 0;
}

.facility-mark-btn {
  flex-shrink: 0;
}

.facility-mark-btn.is-marking {
  border-color: var(--primary);
  color: var(--primary-dark);
}

.facility-msg {
  font-size: 12.5px;
  color: var(--primary-dark);
  background: var(--primary-soft);
  border-radius: 8px;
  padding: 5px 9px;
}

.facility-confirm {
  width: 100%;
}

.facility-confirm:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

:deep(.facility-marker) {
  background: transparent;
  border: none;
}

:deep(.facility-dot) {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  border: 2px solid #fff;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
}

:deep(.facility-dot.pending) {
  background: var(--primary);
  width: 26px;
  height: 26px;
}

/* ---------- 体验标记（友好/不友好） ---------- */
.community-panel {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.community-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 13.5px;
}

.community-head span {
  color: var(--muted);
  font-size: 12px;
}

.community-start {
  width: 100%;
}

.mark-row {
  display: flex;
  gap: 6px;
  align-items: center;
}

.mark-choice {
  flex: 1;
  border: 1.5px solid var(--line);
  background: #fffdfb;
  border-radius: 10px;
  padding: 6px 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--muted);
  cursor: pointer;
}

.mark-choice.active {
  border-color: #2f8f8a;
  color: #1f6b67;
  background: #e2f2f0;
}

.mark-choice.bad.active {
  border-color: #b3452f;
  color: #8f3524;
  background: #f7e4df;
}

.mark-score {
  width: 34px;
  height: 30px;
  border: 1.5px solid var(--line);
  background: #fffdfb;
  border-radius: 8px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--muted);
  cursor: pointer;
}

.mark-score.active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.mark-score-label {
  font-size: 12.5px;
  color: var(--muted);
}

.mark-actions {
  display: flex;
  gap: 8px;
}

:deep(.community-marker) {
  background: transparent;
  border: none;
}

:deep(.community-dot) {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  border: 2px solid #fff;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
}

:deep(.community-dot.pending) {
  width: 24px;
  height: 24px;
}

:deep(.community-popup) {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 200px;
  font-size: 13px;
}

:deep(.community-popup p) {
  margin: 0;
  color: var(--muted);
}

:deep(.community-popup img) {
  max-width: 180px;
  border-radius: 8px;
  border: 1px solid var(--line);
}

.map-side {
  position: absolute;
  top: 14px;
  right: 14px;
  z-index: 620;
  width: 310px;
  max-height: calc(100% - 28px);
  overflow-y: auto;
  padding: 14px;
  border-radius: 16px;
  background: rgba(255, 253, 249, 0.96);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
  backdrop-filter: blur(8px);
}

.side-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.side-head h3 {
  font-size: 19px;
  line-height: 1.3;
}

.side-head p {
  color: var(--muted);
  font-size: 12.5px;
  margin-top: 2px;
}

.nav-btn {
  margin-top: 12px;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 0;
  border-radius: 10px;
  padding: 10px;
  background: #1753a6;
  color: white;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}
.nav-btn:hover { background: #143f80; }
.line.route { border-top: 4px solid #1959be; }
.line.offset { border-top: 3px dashed #51483d; }
.routing :deep(.bldg-label-host),
.routing :deep(.bldg-label.has-class) { pointer-events: none; }
.routing :deep(.bldg-label) {
  transform: translate(-50%, -50%);
  border-color: transparent;
  background: rgba(255, 255, 255, 0.82);
}
.routing :deep(.bldg-label em) { display: none; }
.routing :deep([title="学生食堂"] .bldg-label) { transform: translate(-65%, -155%); }
.routing :deep([title="学生公寓"] .bldg-label) { transform: translate(-100%, -50%); }
.routing :deep(.leaflet-routeLines-pane) { pointer-events: none; }
:deep(.route-pin b) {
  display: grid;
  place-items: center;
  color: white;
  font-size: 15px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #126452;
  border: 2px solid white;
  box-shadow: 0 2px 5px #0004;
}
:deep(.route-pin.finish b) { background: #a54124; }
:deep(.route-pin::after) {
  content: '';
  position: absolute;
  left: 10px;
  bottom: 0;
  border: 6px solid transparent;
  border-bottom: 0;
  border-top: 9px solid #126452;
}
:deep(.route-pin.finish::after) { border-top-color: #a54124; }
:deep(.route-arrow i) {
  display: block;
  width: 10px;
  height: 10px;
  background: white;
  clip-path: polygon(0 0, 100% 50%, 0 100%, 30% 50%);
}
.quick-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 12px 0 10px;
  padding-bottom: 12px;
  border-bottom: 1px dashed var(--line);
}

.quick-chip {
  border: 1px solid var(--line);
  background: var(--bg-soft);
  color: var(--ink);
  border-radius: 999px;
  padding: 5px 10px;
  font-size: 12.5px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.quick-chip:hover {
  border-color: var(--primary);
  color: var(--primary-dark);
}

.quick-chip.active {
  background: #99482e;
  border-color: #99482e;
  color: #fff;
}

.selected-card {
  padding: 12px;
  border-radius: 12px;
  background: var(--primary-soft);
  border: 1px solid #efd5c3;
}

.selected-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.selected-head strong {
  font-size: 16px;
}

.selected-cat {
  display: block;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.4;
}

.floor-count {
  flex-shrink: 0;
  font-size: 11.5px;
  color: var(--primary-dark);
  background: #fff;
  border-radius: 999px;
  padding: 2px 8px;
}

.floor-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 10px 0 8px;
}

.floor-tab {
  border: 1px solid #e5cdbd;
  background: #fff;
  color: var(--ink);
  border-radius: 8px;
  padding: 3px 10px;
  font-size: 12.5px;
  cursor: pointer;
}

.floor-tab.active {
  background: #99482e;
  border-color: #99482e;
  color: #fff;
  font-weight: 600;
}

.original-link {
  margin-left: auto;
  border: 0;
  padding: 4px;
  color: #873e27;
  background: none;
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}

.room-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 35px;
  border-top: 1px solid #e5cdbd;
  font-size: 13px;
  color: #614535;
}

.room-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}

.room-list button {
  background: #fff;
  color: #144c46;
  border: 1px solid #accbc1;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 600;
  padding: 6px 0;
  cursor: pointer;
}

.room-list button:hover {
  border-color: #145e55;
}

.room-list button[aria-pressed="true"] {
  color: white;
  background: #145e55;
}

.dot.classroom {
  background: #bde9da;
  border-color: #267467;
}

.dot.staffroom {
  background: #ffe7a7;
  border-color: #856126;
}

:deep(.room-label) {
  color: #103f39;
  font: bold 12px/18px Arial, sans-serif;
  white-space: nowrap;
  text-align: center;
  pointer-events: none;
}

:deep(.room-label.compact) {
  font-size: 11px;
  letter-spacing: -0.4px;
}

:deep(.room-label.is-active) {
  color: white;
}

:deep(.indoor-room:hover) {
  stroke: #103f39;
  stroke-width: 3;
}

.no-floor,
.side-hint {
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.6;
  margin: 8px 0;
}

.no-floor {
  margin: 10px 0 0;
}

.plan-btn {
  width: 100%;
  margin-top: 10px;
  padding: 9px;
  border: 1px solid var(--primary);
  border-radius: 10px;
  background: #fff;
  color: var(--primary-dark);
  font-weight: 600;
  font-size: 13.5px;
  cursor: pointer;
}

.plan-btn:hover {
  background: var(--primary-soft);
}

.map-source {
  margin-top: 9px;
  font-size: 10.5px;
  color: var(--muted);
  line-height: 1.5;
}

.map-source a {
  color: var(--primary-dark);
}

.map-legend {
  position: absolute;
  left: 14px;
  bottom: 14px;
  z-index: 620;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  max-width: 330px;
  padding: 8px 12px;
  border-radius: 12px;
  background: rgba(255, 253, 249, 0.94);
  border: 1px solid var(--line);
  box-shadow: 0 2px 10px rgba(90, 62, 40, 0.08);
  font-size: 11.5px;
  color: var(--ink);
}

.map-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.dot {
  width: 11px;
  height: 11px;
  border-radius: 3px;
  border: 1px solid rgba(90, 62, 40, 0.25);
}

.dot.teaching {
  background: #f6ddca;
}

.dot.dorm {
  background: #eadfd2;
}

.dot.dining {
  background: #f6e6bf;
}

.dot.sports {
  background: #d9ead2;
}

.line {
  width: 14px;
  height: 0;
  border-top: 2px solid #7fb0cf;
}

.line.path {
  border-top: 2px dashed #a98f7c;
}

.viewer-mask {
  position: fixed;
  inset: 0;
  z-index: 4000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(45, 34, 26, 0.6);
  backdrop-filter: blur(3px);
}

.viewer {
  width: min(1100px, 96vw);
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  background: var(--card);
  border-radius: 18px;
  box-shadow: 0 24px 70px rgba(30, 20, 12, 0.35);
  overflow: hidden;
}

.viewer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--line);
}

.viewer-head h3 {
  font-size: 18px;
  line-height: 1.35;
}

.viewer-head p {
  font-size: 12px;
  color: var(--muted);
  margin-top: 2px;
}

.viewer-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.viewer-actions button,
.viewer-actions a {
  border: 1px solid var(--line);
  background: var(--bg-soft);
  color: var(--ink);
  border-radius: 8px;
  min-width: 30px;
  height: 30px;
  padding: 0 8px;
  font-size: 13px;
  line-height: 28px;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
}

.viewer-actions button:hover,
.viewer-actions a:hover {
  border-color: var(--primary);
  color: var(--primary-dark);
}

.viewer-zoom {
  font-size: 12px;
  color: var(--muted);
  min-width: 42px;
  text-align: center;
}

.viewer-close {
  font-size: 19px !important;
  line-height: 26px !important;
  background: var(--primary) !important;
  border-color: var(--primary) !important;
  color: #fff !important;
}

.viewer-floors {
  display: flex;
  gap: 6px;
  padding: 10px 18px 0;
}

.viewer-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 14px 18px 18px;
  background: #faf7f1;
  text-align: center;
}

.viewer-body img {
  display: inline-block;
  max-width: none;
  height: auto;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 2px 14px rgba(90, 62, 40, 0.08);
}

:deep(.bldg-label-host) {
  width: 0 !important;
  height: 0 !important;
  background: none;
  border: none;
}

:deep(.bldg-label) {
  position: absolute;
  transform: translate(calc(-50% + var(--ox, 0px)), calc(-50% + var(--oy, 0px)));
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(255, 253, 249, 0.86);
  border: 1px solid rgba(201, 111, 74, 0.22);
  color: #4b3a2d;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.45;
  white-space: nowrap;
  pointer-events: none;
  text-shadow: 0 1px 0 #fff;
}

:deep(.bldg-label.has-class) {
  pointer-events: auto;
  border-color: rgba(201, 111, 74, 0.55);
  color: #8f452c;
}

:deep(.bldg-label em) {
  font-style: normal;
  font-size: 9px;
  font-weight: 700;
  color: #fff;
  background: var(--primary);
  border-radius: 3px;
  padding: 0 3px;
  line-height: 1.5;
}

:deep(.building-tooltip) {
  font-size: 12px;
  border-radius: 8px;
  padding: 4px 8px;
  color: var(--ink);
  border-color: var(--line);
  box-shadow: var(--shadow);
}

:deep(.leaflet-control-attribution) {
  font-size: 10px;
  background: rgba(255, 253, 249, 0.82);
}

@media (max-width: 900px) {
  .gaoxin-map-wrap {
    height: auto;
    display: flex;
    flex-direction: column;
    overflow: visible;
    background: transparent;
  }

  .gaoxin-map {
    position: relative;
    height: 56vh;
    min-height: 360px;
    border-radius: var(--radius);
    overflow: hidden;
  }

  .map-side {
    position: relative;
    top: auto;
    right: auto;
    width: auto;
    max-height: none;
    margin-top: 12px;
    order: 2;
  }

  .map-legend {
    position: static;
    align-self: flex-start;
    margin-top: 6px;
    max-width: 100%;
    padding: 5px 8px;
    box-shadow: none;
  }

  .floor-tab,
  .quick-chip,
  .room-list button {
    min-height: 40px;
  }

  .viewer-head {
    flex-direction: column;
    gap: 8px;
  }

  .viewer-actions {
    flex-wrap: wrap;
  }
}
</style>
