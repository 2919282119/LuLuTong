import { chromium } from 'playwright-core'
import fs from 'node:fs'

const SHOTS = '.verify'
fs.mkdirSync(SHOTS, { recursive: true })

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
page.on('pageerror', (e) => console.error('PAGE ERROR:', e.message))
page.on('console', (m) => {
  if (m.type() === 'error') console.error('CONSOLE ERROR:', m.text())
})

let step = 0
const shot = (name) => page.screenshot({ path: `${SHOTS}/${String(++step).padStart(2, '0')}-${name}.png` })

await page.goto('http://localhost:5173/')
await page.waitForSelector('.mic')
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.mic')
await shot('agent-home')

// 1. 语音 Agent：示例芯片 → 报障卡片 → 确认提交
await page.click('.chip:has-text("图书教育中心的无障碍卫生间门锁坏了")')
await page.waitForSelector('button:has-text("确认提交工单")', { timeout: 15000 })
await shot('agent-confirm-card')
await page.click('button:has-text("确认提交工单")')
await page.waitForSelector('text=已创建工单')
await shot('agent-ticket-created')

// 2. 查询进度
await page.fill('.hero input.input', '查询我的报修进度')
await page.click('button:has-text("发送")')
await page.waitForSelector('.qrow', { timeout: 15000 })
await shot('agent-query')

// 3. 陪行求助
await page.fill('.hero input.input', '我需要有人陪我去师生活动中心')
await page.click('button:has-text("发送")')
await page.waitForSelector('button:has-text("发布陪行求助")', { timeout: 15000 })
await page.click('button:has-text("发布陪行求助")')
await page.waitForSelector('text=已发布 PE')
await shot('agent-escort-created')

// 4. 地图：GeoJSON 教室、楼层切换与复位
await page.click('.tab:has-text("无障碍地图")')
await page.click('.quick-chip:has-text("图书教育中心")')
await page.waitForSelector('path.indoor-room')
await page.click('.room-list button:has-text("GT-B101")')
await page.waitForSelector('.room-label.is-active:has-text("GT-B101")')
await shot('map-detail')
await page.click('.floor-tab:has-text("2F")')
await page.waitForSelector('.room-list button:has-text("GT-B201")')
await page.waitForSelector('.room-label.is-active', { state: 'detached' })
await page.click('.side-head button')
await page.waitForSelector('path.indoor-room', { state: 'detached' })

// 5. 工单列表（残障人士）→ 切维修管理员：地图上点击标注新点位 + 推进工单状态
await page.click('.tab:has-text("报障工单")')
await page.waitForTimeout(300)
await shot('tickets-list')
await page.click('.role-switch button:has-text("维修管理员")')
await page.waitForTimeout(200)
const adminTabs = (await page.locator('.tabs .tab').allTextContents()).map((s) => s.trim())
console.log('  维修管理员可见 Tab:', adminTabs.join(' / '))
if (adminTabs.length !== 2 || !adminTabs.includes('无障碍地图') || !adminTabs.includes('报障工单'))
  throw new Error('管理员 Tab 过滤失败')
if ((await page.locator('button:has-text("提交工单"):visible').count()) !== 0) throw new Error('管理员不应看到报障提交表单')

// 在地图上选楼宇 → 选楼层 → 点击标注 → 确认录入
await page.click('.tab:has-text("无障碍地图")')
await page.click('.quick-chip:has-text("图书教育中心")')
await page.waitForSelector('path.indoor-room')
await page.click('.floor-tab:has-text("2F")')
await page.waitForSelector('.room-list button:has-text("GT-B201")')
await page.fill('.facility-input', '图书教育中心2F无障碍卫生间')
await page.selectOption('.facility-select', 'restroom')
await page.click('button:has-text("在地图上选点")')
const mapBox = await page.locator('.gaoxin-map').boundingBox()
await page.mouse.click(mapBox.x + mapBox.width * 0.42, mapBox.y + mapBox.height * 0.45)
await page.waitForSelector('text=已选点')
await page.click('button:has-text("确认录入")')
await page.waitForSelector('text=已录入点位')
await page.waitForTimeout(300)
const markerCount = await page.locator('.facility-marker:not(.is-pending)').count()
console.log('  地图上已显示点位标记:', markerCount)
if (markerCount < 1) throw new Error('录入的点位未在地图上显示标记')
await shot('admin-add-facility')

await page.click('.tab:has-text("报障工单")')
await page.waitForTimeout(200)
await page.click('button:has-text("开始维修") >> nth=0')
await page.waitForTimeout(200)
await shot('tickets-admin')

// 6. 路线：切回残障人士，新点位出现在报障下拉与地图；默认 师生活动中心→信智大楼 应绕行
await page.click('.role-switch button:has-text("残障人士")')
await page.waitForTimeout(200)
const facilityOpts = await page.locator('.form-card select').first().locator('option').allTextContents()
if (!facilityOpts.some((t) => t.includes('图书教育中心2F无障碍卫生间'))) throw new Error('新录入点位未出现在报障下拉')
await page.click('.tab:has-text("无障碍地图")')
await page.click('.quick-chip:has-text("图书教育中心")')
await page.waitForSelector('path.indoor-room')
await page.click('.floor-tab:has-text("2F")')
await page.waitForTimeout(300)
const disabledMarkers = await page.locator('.facility-marker').count()
console.log('  残障人士地图可见点位标记:', disabledMarkers)
if (disabledMarkers < 1) throw new Error('残障人士在地图上未看到录入的点位')
await shot('disabled-map-markers')
await page.click('.tab:has-text("路线建议")')
await page.waitForTimeout(400)
await shot('route-detour')

// 7. 陪行：切志愿者接单（无发布表单）
await page.click('.role-switch button:has-text("志愿者")')
await page.waitForTimeout(200)
const volTabs = (await page.locator('.tabs .tab').allTextContents()).map((s) => s.trim())
console.log('  志愿者可见 Tab:', volTabs.join(' / '))
if (volTabs.length !== 2) throw new Error('志愿者 Tab 过滤失败')
await page.click('.tab:has-text("志愿者陪行")')
await page.waitForTimeout(300)
if ((await page.locator('.form-card:visible').count()) !== 0) throw new Error('志愿者不应看到发布表单')
await shot('escort-hall')
await page.click('button:has-text("我来接单") >> nth=0')
await page.waitForTimeout(300)
await shot('escort-accepted')

console.log('ALL UI STEPS PASSED')
await browser.close()
