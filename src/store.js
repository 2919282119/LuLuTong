import { reactive, watch } from 'vue'
import {
  buildings,
  facilities as seedFacilities,
  seedCampusFacilities,
  initialTickets,
  initialEscorts,
} from './data/seed.js'
import campusGeo from './data/gaoxin-campus.json'
import {
  campusFacilityType,
  facilityTypes as campusFacilityTypes,
  legacyFacilityStatus,
  legacyFacilityType,
  parseFloors,
} from './lib/campusFacilities.js'

const KEY = 'wuaixiaoyuan_v3'
const LEGACY_KEY = 'wuaixiaoyuan_v2'
const VERSION = 4

export const buildingMap = Object.fromEntries(buildings.map((b) => [b.id, b]))

// 三类用户：残障人士（全部功能）、志愿者（报障+接任务）、维修管理员（报障处理+地图设施维护）
export const ROLE_TABS = {
  disabled: ['agent', 'map', 'tickets', 'route', 'escort'],
  volunteer: ['tickets', 'map', 'escort'],
  admin: ['tickets', 'map'],
}
export const ROLE_LABEL = { disabled: '残障人士', volunteer: '志愿者', admin: '维修管理员' }

function freshState() {
  // 16 个内置无障碍点位也是统一设施（source: seed），用户与管理员在这里提交、编辑，残障导航直接读取它。
  const campusFacilities = seedCampusFacilities.map((f) => ({
    ...f,
    point: [...f.point],
    floors: [...f.floors],
  }))
  return {
    version: VERSION,
    role: 'disabled',
    campusFacilities,
    accessibleRouting: false,
    // facilities 是统一设施的兼容投影（报障、语音枚举、示意路线用）
    facilities: projectCampusFacilities(campusFacilities),
    tickets: initialTickets.map((t) => ({ ...t })),
    escorts: initialEscorts.map((e) => ({ ...e })),
    communityMarks: [],
    facilityReviews: [],
  }
}

const wings = campusGeo.features
  .filter((f) => f.properties.kind === 'building' && f.properties.name)
  .map((f) => ({ name: f.properties.name, group: f.properties.group, ring: f.geometry.coordinates[0] }))
const wingGroup = Object.fromEntries(wings.map((w) => [w.name, w.group]))
const buildingIdByGroup = Object.fromEntries(buildings.map((b) => [b.name, b.id]))
const seedFacilityIds = new Set(seedFacilities.map((f) => f.id))

function normalizeCampusFacilities(list) {
  if (!Array.isArray(list)) return []
  const unique = new Map()
  for (const f of list) {
    if (!f || typeof f.id !== 'string' || !campusFacilityTypes[f.type]) continue
    if (!Array.isArray(f.point) || f.point.length !== 2 || !f.point.every(Number.isFinite)) continue
    unique.set(f.id, {
      id: f.id,
      name: String(f.name || '').trim(),
      point: [...f.point],
      wing: f.wing || '',
      type: f.type,
      floors: Array.isArray(f.floors) ? [...f.floors] : [],
      status: ['ok', 'closed', 'unknown'].includes(f.status) ? f.status : 'unknown',
      note: f.note || '',
      source: f.source === 'seed' ? 'seed' : f.type === 'entrance' || f.source === 'admin' ? 'admin' : 'user',
      ...(f.type === 'entrance' ? { accessible: f.accessible === true } : {}),
      updatedAt: f.updatedAt || Date.now(),
    })
  }
  return [...unique.values()]
}

// 旧版管理员地图标注保存在 store.facilities（f17 起，无 SVG 坐标）；首次升级时迁入统一设施表。
function fromLegacyReport(f) {
  const type = campusFacilityType[f.type]
  if (!type || !Number.isFinite(f.lat) || !Number.isFinite(f.lng)) return null
  const point = [f.lng, f.lat]
  const group = buildingMap[f.buildingId]?.name
  const candidates = wings.filter((w) => w.group === group)
  let wing = candidates.length === 1 ? candidates[0].name : ''
  if (!wing && candidates.length > 1) {
    const centers = candidates.map((w) => {
      const xs = w.ring.map((p) => p[0])
      const ys = w.ring.map((p) => p[1])
      const center = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
      return { name: w.name, d: (center[0] - point[0]) ** 2 + (center[1] - point[1]) ** 2 }
    })
    wing = centers.sort((a, b) => a.d - b.d)[0].name
  }
  let floors
  if (type === 'elevator') {
    const levels = (buildingMap[f.buildingId]?.floors || []).map((s) => parseInt(s, 10)).filter(Number.isFinite)
    floors = [...new Set([1, ...levels])].sort((a, b) => a - b)
    if (floors.length < 2) floors.push(2)
  } else {
    const level = String(f.floor || '1').replace(/[Ff层]/g, '')
    floors = parseFloors(level, type) || [1]
  }
  return {
    id: f.id,
    name: f.name,
    point,
    wing,
    type,
    floors,
    status: f.status === 'ok' ? 'ok' : 'closed',
    note: f.note || '',
    source: 'admin',
    updatedAt: Date.now(),
  }
}

// 16 个内置点位保留示意 SVG 坐标（路线页 CampusMap 用），随投影一起带出
const seedSvgCoords = Object.fromEntries(
  seedFacilities.filter((f) => typeof f.x === 'number').map((f) => [f.id, { x: f.x, y: f.y }])
)

// 把统一设施投影成报障工单、语音枚举和路线演示认识的兼容记录。只有能归入五栋演示楼宇的设施才投影。
function projectCampusFacilities(list) {
  const projected = []
  for (const f of list) {
    const buildingId = buildingIdByGroup[wingGroup[f.wing]]
    const type = legacyFacilityType[f.type]
    if (!buildingId || !type) continue
    projected.push({
      id: f.id,
      name: f.name,
      type,
      buildingId,
      floor: f.floors.map((n) => n + 'F').join('、'),
      status: legacyFacilityStatus[f.status] || 'occupied',
      note: f.note || undefined,
      lat: f.point[1],
      lng: f.point[0],
      ...(seedSvgCoords[f.id] || {}),
      // 投影随统一设施列表重建，不参与旧版管理员点位的迁移。
      campusSource: true,
    })
  }
  return projected
}

function restore(d) {
  if (!d || typeof d !== 'object') return null
  const defaults = freshState()
  if (d.version === 2) {
    // 合并远程角色版之前，本机用 v2 key 保存过用户标注和导航模式，只迁移这两项新增状态。
    const existing = normalizeCampusFacilities(d.campusFacilities)
    const merged = normalizeCampusFacilities([
      ...seedCampusFacilities.map((f) => ({ ...f, point: [...f.point], floors: [...f.floors] })),
      ...existing,
    ])
    return {
      ...defaults,
      campusFacilities: merged,
      facilities: projectCampusFacilities(merged),
      accessibleRouting: !!d.accessibleRouting,
    }
  }
  if (d.version !== 3 && d.version !== VERSION) return null
  const state = { ...defaults, ...d, version: VERSION }
  if (!ROLE_TABS[state.role]) state.role = 'disabled'
  if (!Array.isArray(state.communityMarks)) state.communityMarks = []
  if (!Array.isArray(state.facilityReviews)) state.facilityReviews = []
  state.accessibleRouting = !!state.accessibleRouting
  const oldFacilities = Array.isArray(d.facilities) ? d.facilities : defaults.facilities
  const kept = []
  const migrated = []
  const legacySeedStatus = {}
  for (const f of oldFacilities) {
    if (!f || typeof f !== 'object' || f.campusSource) continue
    if (seedFacilityIds.has(f.id)) {
      // 内置点位并入统一设施表：迁移前保存在示意 facilities 里的状态（报障变更过）要带到统一记录
      legacySeedStatus[f.id] = f.status
      continue
    }
    const converted = fromLegacyReport(f)
    if (converted) {
      migrated.push(converted)
      continue
    }
    kept.push(f)
  }
  const existing = normalizeCampusFacilities([...(d.campusFacilities || []), ...migrated])
  const haveIds = new Set(existing.map((f) => f.id))
  const statusMap = { ok: 'ok', fault: 'closed', occupied: 'unknown' }
  const seedFill = seedCampusFacilities
    .filter((s) => !haveIds.has(s.id))
    .map((s) => ({
      ...s,
      point: [...s.point],
      floors: [...s.floors],
      status: legacySeedStatus[s.id] ? statusMap[legacySeedStatus[s.id]] || s.status : s.status,
    }))
  state.campusFacilities = normalizeCampusFacilities([...existing, ...seedFill])
  state.facilities = [...kept, ...projectCampusFacilities(state.campusFacilities)]
  return state
}

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const restored = restore(JSON.parse(raw))
      if (restored) return restored
    }
  } catch {}
  try {
    const raw = localStorage.getItem(LEGACY_KEY)
    if (raw) {
      const restored = restore(JSON.parse(raw))
      if (restored) return restored
    }
  } catch {}
  return null
}

export const store = reactive(load() || freshState())

watch(
  store,
  () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(store))
    } catch {}
  },
  { deep: true }
)

const maxNum = (list) => Math.max(1002, ...list.map((x) => parseInt(x.id.replace(/\D/g, ''), 10) || 0))
let ticketSeq = maxNum(store.tickets) + 1
let escortSeq = maxNum(store.escorts) + 1

// 统一保存校内设施，并重建报障/语音助手使用的兼容记录。先写入再更新界面，失败时表单可保留草稿。
export function saveCampusFacilities(list) {
  const facilities = [...store.facilities.filter((f) => !f.campusSource), ...projectCampusFacilities(list)]
  localStorage.setItem(KEY, JSON.stringify({ ...store, campusFacilities: list, facilities }))
  store.campusFacilities = list
  store.facilities = facilities
}

let markSeq = Math.max(1000, ...store.communityMarks.map((x) => parseInt(x.id.replace(/\D/g, ''), 10) || 0)) + 1

// 残障人士/志愿者：地图上的「体验标记」（友好/不友好 + 打分 + 备注 + 照片），与无障碍设施点位是两套数据
export function addCommunityMark({ kind, score, note = '', photo = null, lat, lng }) {
  const m = {
    id: 'MK' + markSeq++,
    kind,
    score,
    note: note.trim(),
    photo,
    lat,
    lng,
    createdAt: Date.now(),
  }
  store.communityMarks.unshift(m)
  return m
}

let reviewSeq = Math.max(1000, ...store.facilityReviews.map((x) => parseInt(x.id.replace(/\D/g, ''), 10) || 0)) + 1

// 残障人士/志愿者：对无障碍点位（store.facilities）的打分评价（1-5 分 + 评价 + 照片），所有角色可见
export function addFacilityReview({ facilityId, score, comment = '', photo = null }) {
  const r = {
    id: 'RV' + reviewSeq++,
    facilityId,
    score,
    comment: comment.trim(),
    photo,
    createdAt: Date.now(),
  }
  store.facilityReviews.unshift(r)
  return r
}

export function facilityById(id) {
  return store.facilities.find((f) => f.id === id)
}

export function createTicket({ facilityId, description, photo = null, reporter = '我', locationText = null, facilityLabel = null }) {
  const ticket = {
    id: 'WX' + ticketSeq++,
    facilityId: facilityId || null,
    locationText,
    facilityLabel,
    description,
    photo,
    status: 'pending',
    reporter,
    createdAt: Date.now(),
  }
  store.tickets.unshift(ticket)
  const f = facilityId ? facilityById(facilityId) : null
  if (f) f.status = 'fault'
  const campusFacility = store.campusFacilities.find((x) => x.id === facilityId)
  if (campusFacility) {
    campusFacility.status = 'closed'
    campusFacility.updatedAt = Date.now()
  }
  return ticket
}

export function advanceTicket(id) {
  const t = store.tickets.find((x) => x.id === id)
  if (!t) return
  if (t.status === 'pending') t.status = 'repairing'
  else if (t.status === 'repairing') {
    t.status = 'done'
    const f = facilityById(t.facilityId)
    if (f && !store.tickets.some((x) => x.facilityId === f.id && x.id !== t.id && x.status !== 'done')) {
      f.status = 'ok'
      const campusFacility = store.campusFacilities.find((x) => x.id === f.id)
      if (campusFacility) {
        campusFacility.status = 'ok'
        campusFacility.updatedAt = Date.now()
      }
    }
  }
}

export function createEscort({ from, to, time, note = '' }) {
  const r = {
    id: 'PE' + escortSeq++,
    from,
    to,
    time: time || '尽快',
    note,
    status: 'open',
    requester: '我',
    volunteer: null,
    createdAt: Date.now(),
  }
  store.escorts.unshift(r)
  return r
}

export function acceptEscort(id, volunteer = '志愿者·小周') {
  const r = store.escorts.find((x) => x.id === id)
  if (r && r.status === 'open') {
    r.status = 'accepted'
    r.volunteer = volunteer
  }
}

export function completeEscort(id) {
  const r = store.escorts.find((x) => x.id === id)
  if (r && r.status === 'accepted') r.status = 'done'
}

export function resetDemo() {
  // 重置演示数据时保留本机录入的校内设施（含内置点位），并重建其报障投影。
  const campusFacilities = store.campusFacilities.map((f) => ({
    ...f,
    point: [...f.point],
    floors: [...f.floors],
  }))
  const defaults = freshState()
  Object.assign(store, defaults, {
    campusFacilities,
    facilities: projectCampusFacilities(campusFacilities),
  })
}

export function formatTime(ts) {
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`
}
