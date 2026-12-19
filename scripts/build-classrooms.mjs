// 教务处《教学楼教室示意图》高新区 12 张图，原件见 public/classrooms。
// https://www.teach.ustc.edu.cn/service/svc-resource/12388.html
// 手工描出标色区域，坐标以原图等比例缩放到长边 825 px 后的左上角为原点。
// 楼宇外轮廓来自 OSM。控制点按各区分别选取，结果仅表示示意位置。
import { readFileSync, writeFileSync } from 'node:fs'

const data = new URL('../src/data/', import.meta.url)
const campus = JSON.parse(readFileSync(new URL('gaoxin-campus.json', data), 'utf8'))
const features = []

// 将图上矩形双线性映射到楼宇控制点（西北、东北、东南、西南）。
function trace(wing, [left, top, right, bottom], corners) {
  const building = campus.features.find(f => f.properties.name === wing)
  const [nw, ne, se, sw] = corners.map(c =>
    Array.isArray(c) ? c : building.geometry.coordinates[0][c])
  function project([x, y]) {
    const u = (x - left) / (right - left)
    const v = (y - top) / (bottom - top)
    return nw.map((_, i) => Number((
      (1 - v) * ((1 - u) * nw[i] + u * ne[i]) +
      v * ((1 - u) * sw[i] + u * se[i])
    ).toFixed(8)))
  }
  return (level, name, outline, kind = 'classroom') => {
    const ring = outline.map(project).reverse() // 经纬度外环逆时针
    ring.push(ring[0])
    const group = building.properties.group
    features.push({
      type: 'Feature',
      id: kind === 'classroom' ? name : `${wing}-${level}F-${name}`,
      properties: { building: group, wing, level, name, kind, accuracy: 'schematic' },
      geometry: { type: 'Polygon', coordinates: [ring] },
    })
  }
}

function rect(x, y, x2, y2) {
  return [[x, y], [x2, y], [x2, y2], [x, y2]]
}

const a = trace('图书教育中心A区', [95, 34, 348, 303], [0, 3, 2, 1])
a(4, 'GT-A401', rect(273, 134, 314, 183))
a(4, 'GT-A403', rect(185, 218, 260, 263))
a(4, 'GT-A405', rect(130, 134, 171, 183))

// B 区南侧有突出部分，主体南墙按 OSM 西段延长。两层教室排列相同。
const b = trace('图书教育中心B区', [389, 26, 792, 173], [1, 2, [117.125059, 31.820379], 0])
for (const level of [1, 2]) {
  const prefix = `GT-B${level}`
  const north = [752, 716, 680, 607, 571, 535, 498, 462, 426]
  north.forEach((x, i) => b(level, prefix + '0' + (i + 1), rect(x, 30, x + 35, 60)))
  for (const [num, x, end] of [[10, 589, 643], [11, 534, 588], [12, 426, 499]]) {
    b(level, prefix + num, [[x, 102], [end, 102], [end, 144], [end - 13, 148], [x + 13, 148], [x, 144]])
  }
  b(level, '教师休息室', rect(515, 74, 533, 100), 'staffroom')
}
const c = trace('图书教育中心C区', [236, 379, 792, 507], [0, 7, 6, 1])
for (const [num, x, end, y] of [[101, 677, 755, 506], [102, 567, 644, 486], [103, 420, 535, 486]]) {
  c(1, 'GT-C' + num, [[x, 422], [x + 3, 414], [x + 11, 410], [end - 11, 410],
    [end - 3, 414], [end, 422], [end, y], [x, y]])
}

// 一楼西侧有延伸，二至四楼按共同的中庭和外墙对齐。
const ground = trace('师生活动中心', [50, 32, 767, 621], [0, 4, 2, 1])
ground(1, 'GH-104', [[54, 36], [323, 36], [323, 198], [300, 198], [288, 225], [54, 225]])
const activity = trace('师生活动中心', [311, 160, 793, 640], [0, 4, 2, 1])
activity(2, 'GH-206', rect(584, 166, 785, 276))
activity(3, 'GH-320', rect(677, 531, 781, 634))
activity(4, 'GH-407', rect(422, 170, 516, 273))
activity(4, 'GH-408', rect(315, 170, 420, 273))
activity(4, 'GH-412', rect(677, 503, 781, 636))

const g2 = trace('2号学科楼B区', [149, 260, 421, 306], [0, 9, [117.126888, 31.818743], 1])
for (const level of [3, 4, 5]) {
  g2(level, `G2-B${level}02`, rect(151, 261, 203, 305))
  g2(level, `G2-B${level}03`, rect(248, 261, 332, 305))
}

// 教室都在北侧，按北立面宽度投影，避开南翼向东错位的部分。
const g3 = trace('3号学科楼', [118, 85, 636, 624], [
  0, 11, [117.12524, 31.818256], [117.124386, 31.818254],
])
g3(1, 'G3-107', rect(120, 166, 184, 259))
for (const [i, x, end] of [[0, 205, 295], [1, 296, 383], [2, 384, 472]]) {
  g3(1, 'G3-' + (108 + i), rect(x, 166, end, 259))
  g3(1, 'G3-' + (113 + i), rect(x, 261, end, 324))
}

// 信智大楼东翼为校方总图的 C 区。控制点取东翼与南北两翼的接缝。
const gx = trace('信智大楼C区', [477, 242, 590, 563], [0, 8, 3, 2])
gx(10, 'GX-C1001', rect(523, 318, 588, 469))

features.sort((a, b) => a.id.localeCompare(b.id, 'en'))
const rows = features.map(f => '    ' + JSON.stringify(f))
writeFileSync(new URL('gaoxin-classrooms.geojson', data),
  `{\n  "type": "FeatureCollection",\n  "features": [\n${rows.join(',\n')}\n  ]\n}\n`)
