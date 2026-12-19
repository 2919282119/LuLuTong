import { buildings, facilityTypes } from '../data/seed.js'

// 长词在前，避免「第二教学楼」被「教学楼」截断（USTC 东区楼宇）
const BUILDING_ALIASES = [
  ['图书馆', 'lib'],
  ['第二教学楼', 't2'],
  ['二教', 't2'],
  ['第五教学楼', 't5'],
  ['五教', 't5'],
  ['第一教学楼', 't1'],
  ['教学一楼', 't1'],
  ['一教', 't1'],
  ['教学楼', 't1'],
  ['东苑食堂', 'canteen'],
  ['东区食堂', 'canteen'],
  ['食堂', 'canteen'],
  ['餐厅', 'canteen'],
  ['学生公寓', 'dorm'],
  ['宿舍区', 'dorm'],
  ['宿舍', 'dorm'],
  ['公寓', 'dorm'],
  ['运动场', 'field'],
  ['体育场', 'field'],
  ['操场', 'field'],
  ['校医院', 'hospital'],
  ['医院', 'hospital'],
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

function extractTime(text) {
  const m = text.match(/(今天|明天|后天)?\s*(上午|下午|中午|晚上)?\s*(\d{1,2}[点:：]\d{0,2})?/)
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
    reply: '没太听懂你的意思。可以试试说：「图书馆的无障碍卫生间门锁坏了」「查询我的报修进度」「我需要有人陪我去食堂」。',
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

const INTENTS = ['create_ticket', 'query_ticket', 'escort_request', 'unknown']

const SYSTEM_PROMPT = `你是「无碍校园」校园无障碍服务网站的语音助手，把同学的一句话解析成结构化指令。
校园是中国科学技术大学（USTC）东区，楼宇：图书馆、教学一楼、第二教学楼、第五教学楼、东苑食堂、学生公寓、运动场、校医院。
设施类型：坡道(ramp)、无障碍电梯(elevator)、无障碍卫生间(restroom)、低位窗口(low_window)。
只输出 JSON，格式：
{"intent":"create_ticket|query_ticket|escort_request|unknown","location":"楼宇名或空字符串","facility":"设施名称或空字符串","issue":"问题描述(简短中文)或空字符串","destination":"目的地楼宇或空字符串","from":"出发楼宇或空字符串","time":"时间描述或空字符串","reply":"一句简短友好的中文回复"}
意图规则：报修/坏了/故障/损坏→create_ticket；查询进度/状态→query_ticket；需要人陪/引导/志愿者→escort_request；其它→unknown。
地点规则：用户说的地点不在楼宇列表中时也照常判断意图，location 填用户原文（如「信日大楼B区」），不要留空。`

async function callLLM(text) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 9000)
  try {
    const resp = await fetch('/api/llm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: 'deepseek-chat',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
      }),
    })
    if (!resp.ok) throw new Error('llm http ' + resp.status)
    const data = await resp.json()
    const content = data?.choices?.[0]?.message?.content
    return JSON.parse(content)
  } finally {
    clearTimeout(timer)
  }
}

function fromLLM(raw, text) {
  const fallback = parseByRules(text)
  const intent = INTENTS.includes(raw.intent) ? raw.intent : fallback.intent
  const facType = detectFacilityType(raw.facility || '') || fallback.facilityType
  const locationId = matchBuildingId(raw.location) || fallback.locationId
  const rawLoc = (raw.location || '').trim()
  return {
    intent,
    locationId,
    locationText: locationId ? null : rawLoc || fallback.locationText || null,
    facilityType: facType,
    issue: (raw.issue || '').trim() || fallback.issue || '设施异常',
    fromId: matchBuildingId(raw.from) || fallback.fromId,
    destinationId: matchBuildingId(raw.destination) || fallback.destinationId,
    time: (raw.time || '').trim() || fallback.time,
    reply: (raw.reply || '').trim() || fallback.reply,
  }
}

// 优先 DeepSeek 解析，失败/无 key/超时自动降级规则解析
export async function parseText(text) {
  try {
    const raw = await callLLM(text)
    return { ...fromLLM(raw, text), source: 'ai' }
  } catch {
    return { ...parseByRules(text), source: 'rules' }
  }
}

// 把解析结果里的 地点+设施类型 解析成具体设施点位
export function resolveFacility(parsed, facilities) {
  if (!parsed.locationId || !parsed.facilityType) return null
  return (
    facilities.find((f) => f.buildingId === parsed.locationId && f.type === parsed.facilityType) || null
  )
}

export function facilityTypeLabel(type) {
  return facilityTypes[type] || type || ''
}
