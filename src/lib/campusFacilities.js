export const facilityTypes = {
  toilet: '厕所',
  accessibleToilet: '无障碍厕所',
  elevator: '无障碍电梯',
  gate: '无障碍大门',
  entrance: '出入口',
  ramp: '无障碍坡道',
  lowWindow: '低位服务窗口',
}
export const facilityStatus = { ok: '可用', closed: '不可用', unknown: '待核实' }

export function parseFloors(value, type) {
  const floors = [...new Set(value.trim().split(/[,，、\s]+/).map(Number))]
  if (floors.some(n => !Number.isInteger(n) || n === 0 || n < -10 || n > 100)) return null
  if (type === 'elevator' ? floors.length < 2 : floors.length !== 1) return null
  return floors.sort((a, b) => a - b)
}

export function facilityLabel(f) {
  const accessMode = f.type === 'entrance' ? (f.accessible ? '可无障碍通行' : '仅普通通行') : null
  return [f.name, facilityTypes[f.type], f.wing, f.floors.map(n => n + 'F').join('、'), accessMode, facilityStatus[f.status]]
    .filter(Boolean).join(' · ')
}

// 报障工单、语音助手和示意路线仍使用早期数据结构，这里把统一的校内设施投影过去。
export const legacyFacilityType = {
  toilet: 'toilet',
  accessibleToilet: 'restroom',
  elevator: 'elevator',
  gate: 'gate',
  ramp: 'ramp',
  lowWindow: 'lowWindow',
}

export const legacyFacilityStatus = { ok: 'ok', closed: 'fault', unknown: 'occupied' }

export const campusFacilityType = {
  toilet: 'toilet',
  accessibleToilet: 'accessibleToilet',
  restroom: 'accessibleToilet',
  elevator: 'elevator',
  gate: 'gate',
  ramp: 'ramp',
  lowWindow: 'lowWindow',
}
