// 校园布局基于 USTC 东区真实 POI（来自 map.ustc.edu.cn search_pois 接口的楼名与相对坐标，
// 换算到 800x500 画布并做了防重叠微调），楼宇 rect 的 x/y 为左上角
export const buildings = [
  { id: 'lib', name: '图书馆', x: 360, y: 230, w: 120, h: 60 },
  { id: 't1', name: '教学一楼', x: 425, y: 113, w: 110, h: 54 },
  { id: 't2', name: '第二教学楼', x: 545, y: 178, w: 110, h: 54 },
  { id: 't5', name: '第五教学楼', x: 645, y: 83, w: 110, h: 54 },
  { id: 'canteen', name: '东苑食堂', x: 505, y: 293, w: 110, h: 54 },
  { id: 'dorm', name: '学生公寓', x: 250, y: 302, w: 120, h: 56 },
  { id: 'field', name: '运动场', x: 100, y: 268, w: 130, h: 64 },
  { id: 'hospital', name: '校医院', x: 45, y: 399, w: 110, h: 52 },
]

export const landmarks = [
  { name: '眼镜湖', type: 'lake', x: 575, y: 104 },
  { name: '黄山路大门', type: 'gate', x: 628, y: 60 },
]

export const facilityTypes = {
  ramp: '坡道',
  elevator: '无障碍电梯',
  restroom: '无障碍卫生间',
  lowWindow: '低位窗口',
}

export const facilities = [
  { id: 'f1', name: '图书馆正门坡道', type: 'ramp', buildingId: 'lib', x: 420, y: 302, status: 'ok' },
  { id: 'f2', name: '图书馆无障碍电梯', type: 'elevator', buildingId: 'lib', x: 378, y: 244, status: 'ok' },
  { id: 'f3', name: '图书馆无障碍卫生间', type: 'restroom', buildingId: 'lib', x: 462, y: 244, status: 'ok' },
  { id: 'f4', name: '教学一楼无障碍卫生间', type: 'restroom', buildingId: 't1', x: 505, y: 127, status: 'ok' },
  { id: 'f5', name: '教学一楼无障碍电梯', type: 'elevator', buildingId: 't1', x: 455, y: 127, status: 'ok' },
  { id: 'f6', name: '东苑食堂低位窗口', type: 'lowWindow', buildingId: 'canteen', x: 560, y: 305, status: 'occupied', note: '午餐高峰临时占用' },
  { id: 'f7', name: '东苑食堂东侧坡道', type: 'ramp', buildingId: 'canteen', x: 612, y: 322, status: 'ok' },
  { id: 'f8', name: '学生公寓入口坡道', type: 'ramp', buildingId: 'dorm', x: 310, y: 316, status: 'fault', note: '路面砖块破损' },
  { id: 'f9', name: '第二教学楼无障碍电梯', type: 'elevator', buildingId: 't2', x: 600, y: 192, status: 'ok' },
  { id: 'f10', name: '校医院低位窗口', type: 'lowWindow', buildingId: 'hospital', x: 100, y: 411, status: 'ok' },
  { id: 'f11', name: '运动场无障碍坡道', type: 'ramp', buildingId: 'field', x: 165, y: 282, status: 'ok' },
  { id: 'f12', name: '第五教学楼无障碍电梯', type: 'elevator', buildingId: 't5', x: 700, y: 97, status: 'ok' },
]

// 楼宇连通图：facilityIds 为该路段上的无障碍设施，任一不可用则此路段不可通行
export const edges = [
  { id: 'e1', from: 'lib', to: 't1', name: '图书馆—一教步道', facilityIds: ['f1'] },
  { id: 'e2', from: 'lib', to: 'canteen', name: '图书馆—东苑步道', facilityIds: [] },
  { id: 'e3', from: 'lib', to: 'dorm', name: '图书馆—公寓步道', facilityIds: ['f8'] },
  { id: 'e4', from: 'dorm', to: 'field', name: '公寓—运动场步道', facilityIds: [] },
  { id: 'e5', from: 'field', to: 'lib', name: '运动场—图书馆步道', facilityIds: ['f11'] },
  { id: 'e6', from: 't1', to: 't2', name: '一教—二教步道', facilityIds: ['f5'] },
  { id: 'e7', from: 't1', to: 't5', name: '一教—五教步道', facilityIds: [] },
  { id: 'e8', from: 't2', to: 'canteen', name: '二教—东苑步道', facilityIds: ['f7'] },
  { id: 'e9', from: 't2', to: 't5', name: '二教—五教步道', facilityIds: ['f9'] },
  { id: 'e10', from: 'field', to: 'hospital', name: '运动场—校医院步道', facilityIds: [] },
  { id: 'e11', from: 'dorm', to: 'hospital', name: '公寓—校医院步道', facilityIds: [] },
]

export const ticketStatusLabel = { pending: '待处理', repairing: '维修中', done: '已完成' }
export const facilityStatusLabel = { ok: '正常', fault: '故障', occupied: '占用/维护' }
export const escortStatusLabel = { open: '待接单', accepted: '已接单', done: '已完成' }

const now = Date.now()

export const initialTickets = [
  {
    id: 'WX1001',
    facilityId: 'f8',
    description: '学生公寓入口坡道砖块松动破损，轮椅通行不便',
    photo: null,
    status: 'repairing',
    reporter: '匿名同学',
    createdAt: now - 3 * 3600 * 1000,
  },
  {
    id: 'WX1002',
    facilityId: 'f10',
    description: '校医院低位窗口服务按钮松动',
    photo: null,
    status: 'done',
    reporter: '匿名同学',
    createdAt: now - 26 * 3600 * 1000,
  },
]

export const initialEscorts = [
  {
    id: 'PE1001',
    from: 'dorm',
    to: 'lib',
    time: '明天 08:00',
    note: '需要引导至图书馆自习区',
    status: 'open',
    requester: '我',
    volunteer: null,
    createdAt: now - 1800 * 1000,
  },
  {
    id: 'PE1002',
    from: 'field',
    to: 'canteen',
    time: '今天 12:10',
    note: '轮椅出行，需要协助',
    status: 'accepted',
    requester: '匿名同学',
    volunteer: '志愿者·小陈',
    createdAt: now - 2 * 3600 * 1000,
  },
]
