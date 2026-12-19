import { chromium } from 'playwright-core'
import fs from 'node:fs'
import assert from 'node:assert/strict'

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
await page.click('.chip:has-text("图书馆的无障碍卫生间门锁坏了")')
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
await page.fill('.hero input.input', '我需要有人陪我去食堂')
await page.click('button:has-text("发送")')
await page.waitForSelector('button:has-text("发布陪行求助")', { timeout: 15000 })
await page.click('button:has-text("发布陪行求助")')
await page.waitForSelector('text=已发布 PE')
await shot('agent-escort-created')

// 助手预填的示意校区路线与高新校区导航分开，使用与默认值相反的方向验证预填。
await page.fill('.hero input.input', '从图书馆到学生公寓怎么走')
await page.click('button:has-text("发送")')
await page.getByRole('button', { name: '查看路线页' }).click()
const prefilled = page.locator('.route-demo .controls select')
await prefilled.first().waitFor({ state: 'visible' })
assert.equal(await prefilled.first().inputValue(), 'lib')
assert.equal(await prefilled.last().inputValue(), 'dorm')
await page.getByRole('button', { name: '切换到高新校区导航' }).click()
await page.waitForSelector('.route-hint')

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

// 5. 工单：列表 + 后勤推进
await page.click('.tab:has-text("报障工单")')
await page.waitForTimeout(300)
await shot('tickets-list')
await page.click('button:has-text("后勤视角")')
await page.waitForTimeout(200)
await page.click('button:has-text("开始维修") >> nth=0')
await page.waitForTimeout(200)
await shot('tickets-logistics')

// 6. 高新校区：手动选点、交换、清空、地点列表和楼宇入口
await page.click('.tab:has-text("路线建议")')
await page.waitForSelector('.route-hint')
const map = page.locator('.gaoxin-map')
await map.click({ position: { x: 225, y: 300 } })
await map.click({ position: { x: 510, y: 370 } })
await page.waitForSelector('path.route-path')
const start = await page.locator('.route-pin.start').getAttribute('title')
await page.click('.actions button:has-text("交换起终点")')
assert.equal(await page.locator('.route-pin.finish').getAttribute('title'), start.replace('起点', '终点'))
await page.getByRole('button', { name: '清空', exact: true }).click()
assert.equal(await page.locator('.route-pin, .route-path, .route-offset').count(), 0)
await page.getByLabel('起点地点').selectOption({ label: '西门' })
await page.getByLabel('终点地点').selectOption({ label: '东门' })
await page.waitForSelector('path.route-path')
await page.waitForFunction(() => [...document.querySelectorAll('.leaflet-tile')].every(tile => tile.complete), null, { timeout: 3000 }).catch(() => {})
await page.waitForTimeout(250)
await shot('campus-navigation')
await page.getByText('返回楼宇').click()
await page.click('.quick-chip:has-text("图书教育中心")')
await page.click('.room-list button:has-text("GT-B101")')
await page.getByText('导航到GT-B101').click()
await page.getByLabel('起点地点').selectOption({ label: '南门' })
await page.waitForSelector('path.route-path')
assert.match(await page.locator('.route-pin.finish').getAttribute('title'), /GT-B101/)
await page.click('.route-demo summary')
await shot('route-detour')

// 7. 陪行：列表 + 接单
await page.click('.tab:has-text("志愿者陪行")')
await page.waitForTimeout(300)
await shot('escort-list')
await page.click('button:has-text("我来接单") >> nth=0')
await page.waitForTimeout(300)
await shot('escort-accepted')

console.log('ALL UI STEPS PASSED')
await browser.close()
