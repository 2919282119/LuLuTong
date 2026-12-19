import { formatTime } from '../store.js'

// 地图上选中无障碍点位后弹出的详情弹窗：名称 + 评价汇总 + 最新评价（评分/文字/照片）+ 可选编辑入口
export function buildFacilityPopup(title, reviews, onEdit) {
  const el = document.createElement('div')
  el.className = 'facility-popup'
  const head = document.createElement('strong')
  head.textContent = title
  el.appendChild(head)

  if (!reviews.length) {
    const p = document.createElement('p')
    p.className = 'facility-popup-empty'
    p.textContent = '暂无评价'
    el.appendChild(p)
  } else {
    const avg = (reviews.reduce((s, r) => s + r.score, 0) / reviews.length).toFixed(1)
    const sum = document.createElement('p')
    sum.className = 'facility-popup-avg'
    sum.textContent = `平均 ${avg} 分 · ${reviews.length} 条评价`
    el.appendChild(sum)
    for (const r of reviews.slice(0, 5)) {
      const item = document.createElement('div')
      item.className = 'facility-review'
      const row = document.createElement('div')
      row.className = 'facility-review-head'
      const sc = document.createElement('span')
      sc.className = 'facility-review-score'
      sc.textContent = `${r.score} 分`
      const tm = document.createElement('span')
      tm.className = 'facility-review-time'
      tm.textContent = formatTime(r.createdAt)
      row.appendChild(sc)
      row.appendChild(tm)
      item.appendChild(row)
      if (r.comment) {
        const p = document.createElement('p')
        p.textContent = r.comment
        item.appendChild(p)
      }
      if (r.photo) {
        const img = document.createElement('img')
        img.src = r.photo
        img.alt = '评价照片'
        item.appendChild(img)
      }
      el.appendChild(item)
    }
  }

  if (onEdit) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'facility-popup-edit'
    btn.textContent = '查看 / 编辑设施'
    btn.addEventListener('click', onEdit)
    el.appendChild(btn)
  }
  return el
}
