<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import { store, saveCampusFacilities } from '../store.js'
import { facilityTypes, facilityStatus, facilityLabel, parseFloors } from '../lib/campusFacilities.js'
import { inCampus, inside, distance, distanceToRing, roadOffset } from '../lib/campusRoute.js'
import { buildFacilityPopup } from '../lib/facilityPopup.js'
import campus from '../data/gaoxin-campus.json'

const props = defineProps({ map: { type: Object, required: true }, level: Number, building: String })
const open = defineModel('open', { type: Boolean })
const emit = defineEmits(['locate', 'navigate'])
const map = props.map
const markers = L.layerGroup()
const panel = ref(null)
const draft = ref(null)
const message = ref('')
const error = ref('')
const symbols = { toilet: 'WC', accessibleToilet: '♿', elevator: '↕', gate: '门', entrance: '入', ramp: '坡', lowWindow: '窗' }
const wings = campus.features.filter(f => f.properties.kind === 'building' && f.properties.name)
  .map(f => ({ name: f.properties.name, group: f.properties.group, ring: f.geometry.coordinates[0] }))
  .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
const isAdmin = computed(() => store.role === 'admin')
const typeOptions = computed(() => Object.fromEntries(
  Object.entries(facilityTypes).filter(([type]) => isAdmin.value || type !== 'entrance')
))

function wingCenter(wing) {
  const center = L.latLngBounds(wing.ring.map(([x, y]) => [y, x])).getCenter()
  return [center.lng, center.lat]
}

function blank() {
  const fromMap = wings.filter(w => w.group === props.building)
  const wing = fromMap.length === 1 ? fromMap[0] : null
  const admin = isAdmin.value
  return {
    type: 'accessibleToilet', status: admin ? 'ok' : 'unknown', name: '',
    point: wing ? wingCenter(wing) : null, levels: String(props.level || 1),
    wing: wing?.name || '', note: '', source: admin ? 'admin' : 'user', accessible: null,
  }
}

function start(f) {
  error.value = message.value = ''
  draft.value = f ? { ...f, levels: f.floors.join(',') } : blank()
  if (f) emit('locate', f.point)
  nextTick(() => {
    if (panel.value) panel.value.scrollTop = 0
  })
}

function chooseWing() {
  const wing = wings.find(w => w.name === draft.value.wing)
  if (!wing) return
  const center = wingCenter(wing)
  if (!draft.value.point || distanceToRing(draft.value.point, wing.ring) > 20) {
    draft.value.point = center
  }
  error.value = ''
  emit('locate', draft.value.point)
}

function typeChanged() {
  if (draft.value.type !== 'entrance') return
  draft.value.levels = '1'
  draft.value.accessible = null
}

function place({ latlng: { lng, lat } }) {
  if (!open.value || !draft.value) return
  const point = [lng, lat]
  if (!inCampus(point)) {
    error.value = '请在高新校区范围内选点。'
    return
  }
  const wing = wings.find(w => inside(point, w.ring))
  const previous = wings.find(w => w.name === draft.value.wing)
  draft.value.wing = wing?.name || (previous && distanceToRing(point, previous.ring) <= 20 ? previous.name : '')
  draft.value.point = point
  error.value = ''
}

function focusMap() {
  map.getContainer().focus({ preventScroll: true })
  map.getContainer().scrollIntoView({ block: 'center' })
}

function placeAtCenter() {
  const target = map.getSize().divideBy(2)
  if (window.innerWidth > 900) target.x -= 165
  place({ latlng: map.containerPointToLatLng(target) })
}

function onKey(e) {
  if (open.value && draft.value && e.key === 'Enter' && e.target === map.getContainer()) {
    e.preventDefault()
    placeAtCenter()
  }
}

function persist(list, text) {
  try {
    saveCampusFacilities(list)
  } catch {
    error.value = '浏览器存储空间不足或不可用，未能保存。'
    return
  }
  draft.value = null
  error.value = ''
  message.value = text
  panel.value.scrollTop = 0
}

function submit() {
  const { id, name, type, point, wing, levels, status, note, accessible } = draft.value
  const floors = parseFloors(levels, type)
  if (!name.trim()) error.value = '请填写设施名称。'
  else if (!point || !inCampus(point)) error.value = '请点击地图标注位置，或选择所在楼宇。'
  else if (!floors) error.value = type === 'elevator' ? '请填写至少两个停靠楼层，用逗号分隔。' : '请填写一个有效楼层。'
  else if (type === 'entrance' && floors[0] !== 1) error.value = '地面出入口请填写 1 楼。'
  else if (type === 'entrance' && !wing) error.value = '请为出入口选择所在楼宇。'
  else if (type === 'entrance' && typeof accessible !== 'boolean') error.value = '请选择该出入口是否可无障碍通行。'
  else if (!wing && (type === 'elevator' || floors[0] !== 1)) error.value = '请为电梯或非一层设施选择所在楼宇。'
  else if (!wing && type === 'gate' && roadOffset(campus.features, point) > 8) error.value = '道路大门请标在距校内道路 8 米以内。楼门请选择所在楼宇。'
  else if (store.campusFacilities.some(f => f.id !== id && f.type === type && f.wing === wing &&
    f.name === name.trim() && f.floors.join() === floors.join() && distance(f.point, point) < 3)) {
    error.value = '此处已有同名设施，请返回列表编辑。'
  } else {
    const item = {
      id: id || 'gx-' + Date.now(), name: name.trim(), point, wing, type, floors, status,
      note: note.trim(), source: draft.value.source || (store.role === 'admin' ? 'admin' : 'user'),
      ...(type === 'entrance' ? { accessible } : {}),
      updatedAt: Date.now(),
    }
    persist([item, ...store.campusFacilities.filter(f => f.id !== id)], '已保存「' + item.name + '」')
  }
}

function remove() {
  if (confirm('删除「' + draft.value.name + '」的设施记录？')) {
    persist(store.campusFacilities.filter(f => f.id !== draft.value.id), '已删除设施')
  }
}

function render() {
  markers.clearLayers()
  const visible = store.campusFacilities.filter(f => {
    if (draft.value?.id === f.id) return false
    const sameBuilding = wings.some(w => w.group === props.building && w.name === f.wing)
    return open.value || !sameBuilding || f.floors.includes(props.level)
  })
  // 同一坐标的多层设施并排显示，保留原始经纬度。
  const groups = new Map()
  for (const f of visible) {
    const key = f.point.join(',')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(f)
  }
  for (const f of visible) {
    const group = groups.get(f.point.join(','))
    const shift = (group.indexOf(f) - (group.length - 1) / 2) * 34
    const label = facilityLabel(f)
    const marker = L.marker([f.point[1], f.point[0]], {
      title: label, pane: 'facilities', keyboard: !draft.value, interactive: !draft.value,
      icon: L.divIcon({
        className: 'facility-pin ' + f.status,
        iconSize: [30, 30], iconAnchor: [15 - shift, 15], html: (symbols[f.type] || '点') + (f.status === 'closed' ? '<sup>×</sup>' : f.status === 'unknown' ? '<sup>?</sup>' : ''),
      }),
    }).addTo(markers)
    marker.getElement().setAttribute('aria-label', label)
    const tooltip = document.createElement('span')
    tooltip.textContent = label
    marker.bindTooltip(tooltip, { direction: 'top', offset: [0, -14] })
    // 选中点位先弹出设施信息与评价，可从弹窗进入查看/编辑（出入口仅管理员可编辑）
    const reviews = store.facilityReviews.filter((r) => r.facilityId === f.id)
    marker.bindPopup(
      buildFacilityPopup(label, reviews, () => {
        marker.closePopup()
        open.value = true
        nextTick(() => {
          if (f.type === 'entrance' && !isAdmin.value) draft.value = null
          else start(f)
        })
      }),
      { minWidth: 180 }
    )
  }
  const point = draft.value?.point
  if (point) L.circleMarker([point[1], point[0]], {
    pane: 'facilities', radius: 9, weight: 4, color: '#fff', fillColor: '#154fb6', fillOpacity: 1, interactive: false,
  }).addTo(markers)
}

watch(open, value => {
  error.value = message.value = ''
  draft.value = null
  if (value && !store.campusFacilities.length) start()
  if (value) nextTick(() => {
    panel.value?.focus({ preventScroll: true })
    if (window.innerWidth <= 900) panel.value?.scrollIntoView({ block: 'start' })
  })
})
watch([open, () => draft.value?.id, () => draft.value?.point, () => props.level, () => props.building], render)
watch(() => store.campusFacilities, render, { deep: true })
watch(() => store.facilityReviews, render, { deep: true })
onMounted(() => {
  markers.addTo(map)
  map.on('click', place)
  map.getContainer().addEventListener('keydown', onKey)
  render()
})
onBeforeUnmount(() => {
  map.off('click', place)
  map.getContainer().removeEventListener('keydown', onKey)
  markers.remove()
})
</script>

<template>
  <aside v-show="open" ref="panel" class="facilities" tabindex="-1" aria-label="高新校区设施">
    <Teleport v-if="open && draft" :to="map.getContainer().parentElement">
      <span class="facility-crosshair" aria-hidden="true">＋</span>
    </Teleport>
    <header>
      <h3>{{ draft ? draft.id ? '编辑设施' : '添加设施' : '校内设施' }}</h3>
      <button class="link" @click="open = false">返回地图</button>
    </header>
    <p class="hint">{{ store.role === 'admin'
      ? '维修管理员可维护校内设施，并标记出入口及其是否可无障碍通行；数据保存在本机浏览器并用于导航。'
      : '用户标注仅保存在本机浏览器，未经校方核实。' }}</p>
    <p v-if="message" role="status" class="notice">{{ message }}</p>
    <form v-if="draft" @submit.prevent="submit">
      <div class="fields">
        <label>设施类型
          <select v-model="draft.type" @change="typeChanged">
            <option v-for="(label, type) in typeOptions" :key="type" :value="type">{{ label }}</option>
          </select>
        </label>
        <label>使用状态
          <select v-model="draft.status">
            <option v-for="(label, key) in facilityStatus" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
      </div>
      <label v-if="draft.type === 'entrance'">无障碍通行
        <select v-model="draft.accessible">
          <option :value="null" disabled>请选择该出入口是否可无障碍通行</option>
          <option :value="true">可无障碍通行（轮椅可进入）</option>
          <option :value="false">仅普通通行（可能有台阶）</option>
        </select>
      </label>
      <label>设施名称
        <input v-model="draft.name" required maxlength="40" placeholder="如 图书教育中心 B 区东门" />
      </label>
      <label>所在楼宇
        <select v-model="draft.wing" @change="chooseWing">
          <option value="">{{ draft.type === 'gate' ? '室外道路大门' : '室外 / 未选择' }}</option>
          <option v-for="w in wings" :key="w.name">{{ w.name }}</option>
        </select>
      </label>
      <div class="location">
        <strong role="status">{{ draft.point ? draft.point.map(n => n.toFixed(6)).join(', ') : '尚未标注位置' }}</strong>
        <p>点击地图标注实际位置，或在地图上按回车选取中心。</p>
        <button type="button" @click="focusMap">地图选点</button>
      </div>
      <label>{{ draft.type === 'elevator' ? '停靠楼层（逗号分隔）' : draft.type === 'entrance' ? '所在楼层（地面出入口填 1）' : '所在楼层（室外填 1）' }}
        <input v-model="draft.levels" required maxlength="100" :placeholder="draft.type === 'elevator' ? '如 1,2,4' : '如 1'" />
      </label>
      <label>位置说明（选填）
        <input v-model="draft.note" maxlength="120" placeholder="如 大厅左侧，需刷卡" />
      </label>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="buttons">
        <button type="button" @click="draft = null; error = ''">取消</button>
        <button class="primary" type="submit">{{ draft.id ? '保存修改' : '提交设施' }}</button>
      </div>
      <button v-if="draft.id" type="button" class="link remove" @click="remove">删除设施</button>
    </form>
    <template v-else>
      <button class="primary" @click="start()">＋ 添加设施</button>
      <p v-if="!store.campusFacilities.length" class="hint">暂无标注。添加设施后可在地图上查看并用于导航。</p>
      <article v-for="f in store.campusFacilities" :key="f.id">
        <strong>{{ f.name }}</strong>
        <p>{{ facilityTypes[f.type] }} · {{ facilityStatus[f.status] }}<template v-if="f.type === 'entrance'"> · {{ f.accessible ? '可无障碍通行' : '仅普通通行' }}</template></p>
        <p>{{ f.wing || '室外' }} · {{ f.floors.map(n => n + 'F').join('、') }}</p>
        <p v-if="f.note">{{ f.note }}</p>
        <small>{{ f.source === 'admin' ? '管理员录入' : f.source === 'seed' ? '内置点位' : '用户标注' }}</small>
        <div class="buttons">
          <button @click="emit('locate', f.point)">查看位置</button>
          <button v-if="isAdmin || f.type !== 'entrance'" @click="start(f)">编辑</button>
          <button
            v-if="f.status === 'ok' && (!store.accessibleRouting || f.type !== 'entrance' || f.accessible)"
            @click="emit('navigate', f)"
          >导航到此</button>
        </div>
      </article>
    </template>
  </aside>
</template>

<style scoped>
.facilities { font-size: 14px; overflow-wrap: anywhere; scroll-margin-top: 180px; }
header, .buttons { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
h3 { font-size: 19px; }
.hint, .location p, article p { font-size: 13px; color: #624d3f; margin: 4px 0 8px; }
article small { display: block; margin-bottom: 8px; color: #786354; font-size: 12px; }
.notice, .location { background: #e6f4ec; color: #125142; padding: 9px; border-radius: 9px; }
form { display: grid; gap: 7px; }
.fields { display: grid; grid-template-columns: 1.2fr 1fr; gap: 8px; }
.fields label { min-width: 0; }
.location { position: relative; }
.location strong { font-size: 13px; }
.location p { margin-bottom: 0; }
.location button { position: absolute; top: 5px; right: 6px; font-size: 12px; min-height: 26px; padding: 3px; }
@media (max-width: 380px) {
  .location button { position: static; min-height: 36px; margin-top: 6px; }
}
label { font-weight: 600; }
input, select, button { background: white; color: var(--ink); border: 1px solid #cdbdae; border-radius: 8px; padding: 7px; }
input, select { display: block; margin-top: 3px; width: 100%; font-weight: 400; }
button { cursor: pointer; min-height: 38px; font-weight: 600; }
.buttons button { flex: 1; }
.primary { width: 100%; background: #135e51; color: white; border-color: #135e51; }
.link { background: none; color: #87402a; border: 0; text-decoration: underline; }
.remove, [role=alert] { color: #9a271a; }
article { border-top: 1px solid var(--line); margin-top: 12px; padding-top: 12px; }
.facility-crosshair {
  display: none;
  position: absolute;
  top: 50%;
  left: calc(50% - 165px);
  transform: translate(-50%, -50%);
  pointer-events: none;
  font: bold 28px/1 sans-serif;
  text-shadow: 0 0 3px white;
  color: #153b7d;
}
:global(.gaoxin-map:focus-visible ~ .facility-crosshair) { display: block; }
@media (max-width: 900px) {
  .facility-crosshair { left: 50%; top: max(28vh, 180px); }
}
:global(.leaflet-marker-icon.facility-pin) {
  display: grid; place-items: center; border: 2px solid white; color: #fff; text-align: center;
  border-radius: 9px; background: #126452; font: bold 15px/1 system-ui; box-shadow: 0 1px 5px #0005;
}
:global(.facility-pin.closed) { background: #a42e20; }
:global(.facility-pin.unknown) { background: #695224; }
:global(.facility-pin sup) {
  position: absolute; right: -6px; top: -6px; background: inherit;
  border: 1px solid white; border-radius: 50%; padding: 2px 4px;
}
</style>
