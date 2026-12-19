import { buildings, facilities, facilityTypes } from '../data/seed.js'
import { askLLM } from './llm.js'

// 长词在前（高新区 5 栋楼）
const BUILDING_ALIASES = [
  ['图书教育中心', 'gt'],
  ['图书馆', 'gt'],
  ['师生活动中心', 'sh'],
  ['活动中心', 'sh'],
  ['2号学科楼', 'b2'],
  ['二号学科楼', 'b2'],
  ['3号学科楼', 'b3'],
  ['三号学科楼', 'b3'],
  ['信智大楼', 'xz'],
  ['信智楼', 'xz'],
]

const FACILITY_PATTERNS = [
  ['elevator', /(无障碍电梯|电梯)/],
  ['restroom', /(无障碍卫生间|卫生间|厕所|洗手间)/],
  ['ramp', /(无障碍坡道|轮椅坡道|坡道)/],
  ['lowWindow', /(低位窗口|窗口|服务台)/],
]

export function detectFacilityType(text) {
  for (const [type, re] of FACILITY_PATTERNS) if (re.test(text)) return type
  return null
}

export function matchBuildingId(text) {
  if (!text) return null
  for (const [word, id] of BUILDING_ALIASES) if (text.includes(word)) return id
  return null
}

export function extractTime(text) {
  const m = (text || '').match(
    /(?:今天|明天|后天)?\s*(?:上午|下午|中午|晚上|早上)?\s*\d{1,2}[点:：]\d{0,2}|(?:今天|明天|后天)\s*(?:上午|下午|中午|晚上|早上)?|(?:上午|下午|中午|晚上|早上)/
  )
  const s = m ? m[0].trim() : ''
  return s || null
}

export function parseByRules(text) {
  const t = (text || '').trim()
  const facilityType = detectFacilityType(t)

  // 按出现顺序收集楼宇提及（长词优先、不重叠）
  const mentions = []
  let rest = t
  for (const [word, id] of BUILDING_ALIASES) {
    let idx = rest.indexOf(word)
    while (idx >= 0) {
      mentions.push({ id, pos: idx, len: word.length })
      rest = rest.slice(0, idx) + '　'.repeat(word.length) + rest.slice(idx + word.length)
      idx = rest.indexOf(word)
    }
  }
  mentions.sort((a, b) => a.pos - b.pos)
  const locIds = mentions.map((m) => m.id)

  // 未匹配到已知楼宇时，尝试提取地图外地点（如「信日大楼B区」「科研楼」）
  let locationText = null
  if (!locIds.length) {
    const m = t.match(
      /([一-龥A-Za-z0-9]{2,12}?(?:大楼|楼|馆|中心|食堂|公寓|学院|礼堂|广场|校区))((?:[A-Za-z0-9]{1,2})?区|[A-Za-z0-9]座)?/
    )
    if (m) {
      const loc = m[1].replace(/^(?:我们|我|现在|目前|正在|正|位于|在|从|到|向|往|去|是|这里|这儿|这边|那|这)+/g, '')
      if (loc.length >= 2) locationText = loc + (m[2] || '')
    }
  }

  const base = {
    intent: 'unknown',
    locationId: locIds[0] || null,
    locationText,
    facilityType,
    issue: '',
    fromId: null,
    destinationId: null,
    time: null,
    reply: '',
  }

  if (/陪|引导|志愿者|带我(去|到)|带我去|帮我去|同行/.test(t)) {
    const fromId = locIds.length >= 2 ? locIds[0] : null
    const destinationId = locIds.length >= 2 ? locIds[1] : locIds[0] || null
    return {
      ...base,
      intent: 'escort_request',
      fromId,
      destinationId,
      time: extractTime(t),
      reply: `明白，我来帮你发布陪行求助${destinationId ? '，目的地是' + nameOfBuilding(destinationId) : ''}，请确认后发布。`,
    }
  }

  if (/怎么走|怎么去|怎样去|怎么到|如何到|路线|导航/.test(t)) {
    const fromId = locIds.length >= 2 ? locIds[0] : null
    const destinationId = locIds.length >= 2 ? locIds[1] : locIds[0] || null
    return {
      ...base,
      intent: 'plan_route',
      fromId,
      destinationId,
      reply: `好的，我来帮你规划无障碍路线${destinationId ? '，目的地是' + nameOfBuilding(destinationId) : ''}。`,
    }
  }

  if (/进度|查询|查一下|查查|到哪|怎么样/.test(t) && /工单|报修|维修|进度|状态|处理/.test(t)) {
    return {
      ...base,
      intent: 'query_ticket',
      reply: '好的，我来帮你查一下相关的工单进度。',
    }
  }

  if (
    /坏|破损|损坏|损|堵|故障|松动|卡住|无法|不能用|不好使|报修|维修/.test(t) ||
    (facilityType && (base.locationId || locationText))
  ) {
    const issue = extractIssue(t, locationText)
    return {
      ...base,
      intent: 'create_ticket',
      issue: issue || '设施异常',
      reply: '好的，我来帮你上报这个设施问题，请确认后提交工单。',
    }
  }

  return {
    ...base,
    reply:
      '没太听懂你的意思。可以试试说：「图书教育中心的无障碍卫生间门锁坏了」「我需要有人陪我去师生活动中心」「从图书教育中心到信智大楼怎么走」。',
  }
}

function nameOfBuilding(id) {
  const b = buildings.find((x) => x.id === id)
  return b ? b.name : id
}

// 从整句里抽取问题短句：取含故障关键词的分句，去掉楼宇/设施/口头语
function extractIssue(t, locationText) {
  const faultRe = /坏|损|故障|堵|卡|松|占用|无法|不能|没反应|用不了|失灵|异常/
  const clauses = t.split(/[，。；！？,.!?;]+/).map((s) => s.trim()).filter(Boolean)
  let core = clauses.find((c) => faultRe.test(c)) || t
  for (const [word] of BUILDING_ALIASES) core = core.split(word).join('')
  if (locationText) core = core.split(locationText).join('')
  core = core
    .replace(/(无障碍电梯|电梯|无障碍卫生间|卫生间|厕所|洗手间|无障碍坡道|轮椅坡道|坡道|低位窗口|窗口|服务台)/g, '')
    .replace(/^(我发现这里的|我发现|我看到|这里|这里的|那里的|那个|这个|我)+/g, '')
    .replace(/^[的里在\s，,。]+/, '')
    .replace(/(需要|要|想|请|麻烦)?(报修|报告|反映|反馈|维修|处理).*$/g, '')
    .replace(/[。！!？?，,\s]+$/, '')
    .trim()
  return core || '设施异常'
}

// 楼宇描述：楼名 + 别名（给 decision model 的 criteria 描述用）
function buildingDesc(b) {
  const aliases = BUILDING_ALIASES.filter(([, id]) => id === b.id).map(([w]) => w)
  return aliases.length ? `${b.name}（${aliases.join('、')}）` : b.name
}

async function fetchDecision(text, facilityList = facilities) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const resp = await fetch('/api/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        text,
        buildings: buildings.map((b) => ({ id: b.id, name: b.name, desc: buildingDesc(b) })),
        facilities: facilityList.map((f) => ({
          id: f.id,
          name: f.name,
          desc: f.floor && !f.name.includes(f.floor) ? `${f.name}（${f.floor}）` : f.name,
        })),
      }),
    })
    if (!resp.ok) return null
    return await resp.json()
  } finally {
    clearTimeout(timer)
  }
}

// 把 decision model 的结构化结果映射成统一解析格式
// 任务分类 + 槽位都来自 choice 题的 criteria（数据库枚举 key），非法值一律丢弃
export function fromDecision(res, text, facilityList = facilities) {
  const rules = parseByRules(text)
  const base = {
    intent: 'unknown',
    locationId: null,
    locationText: null,
    facilityId: null,
    facilityType: null,
    issue: '',
    fromId: null,
    destinationId: null,
    time: null,
    reply: '',
    source: 'decision',
  }
  const fld = res.fields || {}
  const pickBuilding = (id) => buildings.find((b) => b.id === id) || null
  const pickFacility = (id) => facilityList.find((f) => f.id === id) || null

  if (res.task === 'report_ticket') {
    const loc = pickBuilding(fld.location)
    let fac = loc ? pickFacility(fld.facility) : null
    if (loc && fac && fac.buildingId !== loc.id) {
      fac = facilityList.find((f) => f.buildingId === loc.id && f.type === fac.type) || null
    }
    const issue = rules.issue || '设施异常'
    if (!loc) {
      // 地点不在数据库楼宇列表中：沿用规则抽取的地名文本，走地图外工单
      if (rules.locationText || rules.facilityType) {
        return {
          ...base,
          intent: 'create_ticket',
          locationText: rules.locationText,
          facilityType: rules.facilityType,
          issue,
          reply: '好的，已收到报障，请确认后提交工单。',
        }
      }
      return {
        ...base,
        reply: '我猜你想报修，但没能确定具体点位。请说清楚地点和设施（如「图书馆的无障碍卫生间门锁坏了」）。',
      }
    }
    return {
      ...base,
      intent: 'create_ticket',
      locationId: loc.id,
      facilityId: fac ? fac.id : null,
      facilityType: fac ? fac.type : rules.facilityType,
      issue,
      reply: fac
        ? `好的，已识别为报障：${fac.name}，请确认后提交工单。`
        : '好的，已收到报障，请确认工单信息。',
    }
  }

  if (res.task === 'escort_request') {
    const from = pickBuilding(fld.from)
    const to = pickBuilding(fld.to)
    return {
      ...base,
      intent: 'escort_request',
      fromId: from ? from.id : null,
      destinationId: to ? to.id : null,
      time: extractTime(text),
      reply: '好的，已识别为陪行求助，请确认后发布。',
    }
  }

  if (res.task === 'plan_route') {
    const from = pickBuilding(fld.from)
    const to = pickBuilding(fld.to)
    return {
      ...base,
      intent: 'plan_route',
      fromId: from ? from.id : null,
      destinationId: to ? to.id : null,
      reply: '好的，已为你规划无障碍路线。',
    }
  }

  if (res.task === 'query_progress') {
    return {
      ...base,
      intent: 'query_ticket',
      locationId: rules.locationId,
      reply: '好的，我来帮你查一下相关的工单进度。',
    }
  }

  return {
    ...base,
    reply:
      '没太听懂你的意思。可以试试说：「图书教育中心的无障碍卫生间门锁坏了」「我需要有人陪我去师生活动中心」「从图书教育中心到信智大楼怎么走」「查询我的报修进度」。',
  }
}

// ---------- DeepSeek 语音纠错：基于数据库词表修正 ASR 同音错字 ----------
function dbVocabText() {
  const bList = buildings.map((b) => {
    const aliases = BUILDING_ALIASES.filter(([, id]) => id === b.id).map(([w]) => w)
    return `${b.name}（${aliases.join('、')}）`
  })
  return [
    `楼宇：${bList.join('；')}`,
    `设施：${facilities.map((f) => f.name).join('、')}`,
    `设施类型：${Object.values(facilityTypes).join('、')}`,
  ].join('\n')
}

function correctSystemPrompt() {
  return `你是语音转写纠错助手。用户这句话来自中文语音识别，可能有个别同音/近音错字。
只依据下面的校园数据库词表，修正明显写错、且明显对应词表词条的字词（例如「图书管」→「图书馆」）。
句子其余内容、时间、描述一律保持原样，不要改写、不要增删信息。
${dbVocabText()}
只输出 JSON：{"corrected":"修正后的整句","changed":true或false,"notes":"简短纠正说明，无改动则空字符串"}。
没有需要修正的就原样返回原句并令 changed 为 false。`
}

// 返回 {text, note} 或 null（无需修改/DeepSeek 不可用）
export async function correctTranscript(text) {
  try {
    const res = await askLLM(
      [
        { role: 'system', content: correctSystemPrompt() },
        { role: 'user', content: text },
      ],
      { json: true, timeout: 8000, temperature: 0 }
    )
    const corrected = (res.corrected || '').trim()
    if (!corrected || corrected === text) return null
    // 防止模型大改写：长度变化过大直接放弃
    if (corrected.length > text.length * 1.5 || corrected.length < text.length * 0.5) return null
    return { text: corrected, note: (res.notes || '').trim() }
  } catch {
    return null
  }
}

// decision 结果是否可疑（没听懂或关键槽位缺失）→ 值得用 DeepSeek 纠错重跑
function needsCorrection(res) {
  if (!res || !res.ok) return true
  const f = res.fields || {}
  if (res.task === 'other') return true
  if (res.task === 'report_ticket') return f.location === 'none'
  if (res.task === 'escort_request') return f.to === 'none'
  if (res.task === 'plan_route') return f.from === 'none' || f.to === 'none'
  return false
}

// 解析链路：语音输入先 DeepSeek 词表纠错 → decision model 两段式（任务分类 → 枚举槽位）
// → 失败/可疑时规则解析兜底；纠错结果放在返回值的 correction 字段
// facilityList 传 store.facilities 可让管理员新录入的点位也参与槽位枚举
export async function parseText(text, { voice = false, facilityList = facilities } = {}) {
  let working = text
  let correction = null

  const applyFix = async () => {
    const fix = await correctTranscript(text)
    if (!fix) return false
    working = fix.text
    correction = fix
    return true
  }

  if (voice) await applyFix()

  let res = null
  try {
    res = await fetchDecision(working, facilityList)
  } catch {}

  if (!voice && needsCorrection(res) && (await applyFix())) {
    try {
      res = await fetchDecision(working, facilityList)
    } catch {}
  }

  const wrap = (p) => (correction ? { ...p, correction: { from: text, ...correction } } : p)
  if (res && res.ok) return wrap(fromDecision(res, working, facilityList))
  return wrap({ ...parseByRules(working), source: 'rules' })
}

// 把解析结果解析成具体设施点位：优先用 facilityId（同楼可能有多处同类点位），否则按 楼宇+类型
export function resolveFacility(parsed, facilities) {
  if (parsed.facilityId) return facilities.find((f) => f.id === parsed.facilityId) || null
  if (!parsed.locationId || !parsed.facilityType) return null
  return (
    facilities.find((f) => f.buildingId === parsed.locationId && f.type === parsed.facilityType) || null
  )
}

export function facilityTypeLabel(type) {
  return facilityTypes[type] || type || ''
}
