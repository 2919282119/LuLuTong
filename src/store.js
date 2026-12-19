import { reactive, watch } from 'vue'
import {
  buildings,
  facilities as seedFacilities,
  initialTickets,
  initialEscorts,
} from './data/seed.js'

const KEY = 'wuaixiaoyuan_v3'

export const buildingMap = Object.fromEntries(buildings.map((b) => [b.id, b]))

// 三类用户：残障人士（现有全部功能）、志愿者（报障+接任务）、维修管理员（查看和更新报障状态）
export const ROLE_TABS = {
  disabled: ['agent', 'map', 'tickets', 'route', 'escort'],
  volunteer: ['tickets', 'map', 'escort'],
  admin: ['tickets', 'map'],
}
export const ROLE_LABEL = { disabled: '残障人士', volunteer: '志愿者', admin: '维修管理员' }

function freshState() {
  return {
    version: 3,
    role: 'disabled',
    facilities: seedFacilities.map((f) => ({ ...f })),
    tickets: initialTickets.map((t) => ({ ...t })),
    escorts: initialEscorts.map((e) => ({ ...e })),
    communityMarks: [],
  }
}

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw)
      if (d && d.version === 3) {
        if (!ROLE_TABS[d.role]) d.role = 'disabled'
        if (!Array.isArray(d.communityMarks)) d.communityMarks = []
        return d
      }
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
let facilitySeq = Math.max(...store.facilities.map((f) => parseInt(f.id.replace(/\D/g, ''), 10) || 0)) + 1

// 维修管理员录入新无障碍点位（GaoxinMap 点击标注带 lat/lng；无 SVG x/y 不在路线页示意图上标注，不参与路线阻断）
export function addFacility({ name, type, buildingId, floor = '', note = '', lat = null, lng = null }) {
  const f = {
    id: 'f' + facilitySeq++,
    name: name.trim(),
    type,
    buildingId,
    floor: (floor || '').trim(),
    status: 'ok',
    note: note.trim() || undefined,
    lat,
    lng,
  }
  store.facilities.push(f)
  return f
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
  Object.assign(store, freshState())
}

export function formatTime(ts) {
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`
}
