// 高新区教室平面图：图片来自中国科学技术大学教务处《教学楼教室示意图》
// https://www.teach.ustc.edu.cn/service/svc-resource/12388.html
const asset = (file) => `${import.meta.env.BASE_URL}classrooms/${file}`

export const classroomBuildings = [
  {
    key: '图书教育中心',
    name: '图书教育中心',
    category: '教学 · 图书',
    floors: [
      { label: '1F', file: 'library-1f.png' },
      { label: '2F', file: 'library-2f.png' },
      { label: '4F', file: 'library-4f.png' },
    ],
  },
  {
    key: '师生活动中心',
    name: '师生活动中心',
    category: '教学 · 活动',
    floors: [
      { label: '1F', file: 'activity-1f.png' },
      { label: '2F', file: 'activity-2f.png' },
      { label: '3F', file: 'activity-3f.png' },
      { label: '4F', file: 'activity-4f.png' },
    ],
  },
  {
    key: '2号学科楼',
    name: '2号学科楼',
    category: '教学 · 科研',
    floors: [
      { label: '3F', file: 'building2-3f.png' },
      { label: '4F', file: 'building2-4f.png' },
      { label: '5F', file: 'building2-5f.png' },
    ],
  },
  {
    key: '3号学科楼',
    name: '3号学科楼',
    category: '教学 · 科研',
    floors: [{ label: '1F', file: 'building3-1f.png' }],
  },
  {
    key: '信智大楼',
    name: '信智大楼',
    category: '教学 · 科研',
    floors: [{ label: '10F', file: 'xinzhi.png' }],
  },
]

export const classroomByKey = Object.fromEntries(classroomBuildings.map((b) => [b.key, b]))

export const campusPlan = {
  title: '高新校区总平面图',
  file: 'campus-plan.png',
}

export function floorSrc(floor) {
  return asset(floor.file)
}

export function planSrc() {
  return asset(campusPlan.file)
}
