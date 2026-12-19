// 高新区校园布局：5 栋楼（图书教育中心 / 师生活动中心 / 2号学科楼 / 3号学科楼 / 信智大楼）
// 相对位置按教务处《高新校区总平面图》示意排布；无障碍点位与楼层为演示模拟数据
// 楼宇 rect 的 x/y 为左上角（800x500 画布），floors 含教室楼层 + 1F 地面层
export const buildings = [
  { id: 'gt', name: '图书教育中心', x: 325, y: 165, w: 150, h: 90, floors: ['1F', '2F', '4F'] },
  { id: 'xz', name: '信智大楼', x: 555, y: 153, w: 130, h: 84, floors: ['1F', '10F'] },
  { id: 'b3', name: '3号学科楼', x: 325, y: 328, w: 150, h: 84, floors: ['1F'] },
  { id: 'b2', name: '2号学科楼', x: 550, y: 318, w: 140, h: 84, floors: ['1F', '3F', '4F', '5F'] },
  { id: 'sh', name: '师生活动中心', x: 150, y: 345, w: 130, h: 70, floors: ['1F', '2F', '3F', '4F'] },
]

export const landmarks = [
  { name: '北门', type: 'gate', x: 400, y: 30 },
  { name: '南门', type: 'gate', x: 400, y: 486 },
  { name: '东门', type: 'gate', x: 755, y: 240 },
  { name: '西门', type: 'gate', x: 44, y: 240 },
]

export const facilityTypes = {
  ramp: '坡道',
  toilet: '普通厕所',
  gate: '无障碍大门',
  elevator: '无障碍电梯',
  restroom: '无障碍卫生间',
  lowWindow: '低位窗口',
}

// 无障碍点位（含楼层）：x/y 为路线页示意 SVG 坐标；lat/lng 为 GaoxinMap（Leaflet）上的点位坐标
// 管理员在 GaoxinMap 上录入的新点位带 lat/lng、无 x/y（不在路线页 SVG 上标注）
export const facilities = [
  { id: 'f1', name: '图书教育中心1F无障碍坡道', type: 'ramp', buildingId: 'gt', floor: '1F', x: 400, y: 266, lat: 31.82010, lng: 117.12418, status: 'ok' },
  { id: 'f2', name: '图书教育中心无障碍电梯', type: 'elevator', buildingId: 'gt', floor: '1F', x: 357, y: 183, lat: 31.82028, lng: 117.12409, status: 'ok' },
  { id: 'f3', name: '图书教育中心1F无障碍卫生间', type: 'restroom', buildingId: 'gt', floor: '1F', x: 445, y: 183, lat: 31.82028, lng: 117.12428, status: 'ok' },
  { id: 'f4', name: '师生活动中心1F无障碍坡道', type: 'ramp', buildingId: 'sh', floor: '1F', x: 215, y: 425, lat: 31.81852, lng: 117.12336, status: 'fault', note: '路面砖块破损' },
  { id: 'f5', name: '师生活动中心无障碍电梯', type: 'elevator', buildingId: 'sh', floor: '1F', x: 175, y: 360, lat: 31.81868, lng: 117.12327, status: 'ok' },
  { id: 'f6', name: '师生活动中心1F低位服务窗口', type: 'lowWindow', buildingId: 'sh', floor: '1F', x: 252, y: 360, lat: 31.81868, lng: 117.12344, status: 'occupied', note: '午间高峰临时占用' },
  { id: 'f7', name: '3号学科楼1F无障碍坡道', type: 'ramp', buildingId: 'b3', floor: '1F', x: 400, y: 424, lat: 31.81866, lng: 117.12499, status: 'ok' },
  { id: 'f8', name: '3号学科楼无障碍电梯', type: 'elevator', buildingId: 'b3', floor: '1F', x: 355, y: 345, lat: 31.81883, lng: 117.12490, status: 'ok' },
  { id: 'f9', name: '3号学科楼1F无障碍卫生间', type: 'restroom', buildingId: 'b3', floor: '1F', x: 448, y: 345, lat: 31.81883, lng: 117.12508, status: 'ok' },
  { id: 'f10', name: '2号学科楼1F无障碍坡道', type: 'ramp', buildingId: 'b2', floor: '1F', x: 620, y: 415, lat: 31.81866, lng: 117.12685, status: 'ok' },
  { id: 'f11', name: '2号学科楼无障碍电梯', type: 'elevator', buildingId: 'b2', floor: '3F', x: 575, y: 340, lat: 31.81885, lng: 117.12676, status: 'ok' },
  { id: 'f12', name: '2号学科楼3F无障碍卫生间', type: 'restroom', buildingId: 'b2', floor: '3F', x: 665, y: 340, lat: 31.81885, lng: 117.12695, status: 'ok' },
  { id: 'f13', name: '信智大楼1F无障碍坡道', type: 'ramp', buildingId: 'xz', floor: '1F', x: 620, y: 249, lat: 31.82009, lng: 117.12663, status: 'ok' },
  { id: 'f14', name: '信智大楼无障碍电梯', type: 'elevator', buildingId: 'xz', floor: '10F', x: 573, y: 176, lat: 31.82030, lng: 117.12654, status: 'ok' },
  { id: 'f15', name: '信智大楼10F无障碍卫生间', type: 'restroom', buildingId: 'xz', floor: '10F', x: 660, y: 176, lat: 31.82030, lng: 117.12673, status: 'ok' },
  { id: 'f16', name: '信智大楼1F低位服务窗口', type: 'lowWindow', buildingId: 'xz', floor: '1F', x: 572, y: 216, lat: 31.82012, lng: 117.12672, status: 'ok' },
]

// 楼宇连通图：facilityIds 为该路段上的无障碍设施，任一不可用则此路段不可通行
export const edges = [
  { id: 'e1', from: 'gt', to: 'xz', name: '北侧连廊', facilityIds: ['f13'] },
  { id: 'e2', from: 'gt', to: 'sh', name: '西侧步道', facilityIds: ['f4'] },
  { id: 'e3', from: 'gt', to: 'b3', name: '中央步道', facilityIds: ['f1'] },
  { id: 'e4', from: 'sh', to: 'b3', name: '南门步道', facilityIds: [] },
  { id: 'e5', from: 'b3', to: 'b2', name: '南环步道', facilityIds: ['f7'] },
  { id: 'e6', from: 'b2', to: 'xz', name: '东侧步道', facilityIds: ['f10'] },
]

export const ticketStatusLabel = { pending: '待处理', repairing: '维修中', done: '已完成' }
export const facilityStatusLabel = { ok: '正常', fault: '故障', occupied: '占用/维护' }
export const escortStatusLabel = { open: '待接单', accepted: '已接单', done: '已完成' }

const now = Date.now()

export const initialTickets = [
  {
    id: 'WX1001',
    facilityId: 'f4',
    description: '师生活动中心入口坡道砖块松动破损，轮椅通行不便',
    photo: null,
    status: 'repairing',
    reporter: '匿名同学',
    createdAt: now - 3 * 3600 * 1000,
  },
  {
    id: 'WX1002',
    facilityId: 'f16',
    description: '信智大楼1F低位服务窗口按钮松动',
    photo: null,
    status: 'done',
    reporter: '匿名同学',
    createdAt: now - 26 * 3600 * 1000,
  },
]

export const initialEscorts = [
  {
    id: 'PE1001',
    from: 'sh',
    to: 'gt',
    time: '明天 08:00',
    note: '需要引导至图书教育中心自习区',
    status: 'open',
    requester: '我',
    volunteer: null,
    createdAt: now - 1800 * 1000,
  },
  {
    id: 'PE1002',
    from: 'b3',
    to: 'sh',
    time: '今天 12:10',
    note: '轮椅出行，需要协助',
    status: 'accepted',
    requester: '匿名同学',
    volunteer: '志愿者·小陈',
    createdAt: now - 2 * 3600 * 1000,
  },
]

// ---------- 16 个内置无障碍点位作为统一设施（store.campusFacilities）的初始数据 ----------
// wing 为高新校区楼翼名（与 gaoxin-campus.json 的 building name 对应，用于投影回 buildingId 与残障导航）
const CAMPUS_TYPE = { ramp: 'ramp', elevator: 'elevator', restroom: 'accessibleToilet', lowWindow: 'lowWindow' }
const CAMPUS_STATUS = { ok: 'ok', fault: 'closed', occupied: 'unknown' }
const FACILITY_WING = {
  gt: '图书教育中心B区',
  xz: '信智大楼B区',
  b3: '3号学科楼',
  b2: '2号学科楼A区',
  sh: '师生活动中心',
}

export const seedCampusFacilities = facilities.map((f) => {
  const b = buildings.find((x) => x.id === f.buildingId)
  const floors =
    f.type === 'elevator'
      ? (b?.floors || []).map((s) => parseInt(s, 10)).filter(Number.isFinite)
      : [parseInt(f.floor, 10) || 1]
  return {
    id: f.id,
    name: f.name,
    point: [f.lng, f.lat],
    wing: FACILITY_WING[f.buildingId] || '',
    type: CAMPUS_TYPE[f.type] || f.type,
    floors,
    status: CAMPUS_STATUS[f.status] || 'unknown',
    note: f.note || '',
    source: 'seed',
    updatedAt: 0,
  }
})
