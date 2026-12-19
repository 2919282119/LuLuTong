<script setup>
import { computed, ref } from 'vue'
import AgentPanel from './components/AgentPanel.vue'
import GaoxinMap from './components/GaoxinMap.vue'
import TicketPanel from './components/TicketPanel.vue'
import RoutePanel from './components/RoutePanel.vue'
import EscortPanel from './components/EscortPanel.vue'
import { store, resetDemo, ROLE_TABS, ROLE_LABEL } from './store.js'

const tab = ref(ROLE_TABS[store.role]?.[0] || 'agent')
const routePrefill = ref(null)

const tabs = [
  { id: 'agent', label: '语音助手' },
  { id: 'map', label: '无障碍地图' },
  { id: 'tickets', label: '报障工单' },
  { id: 'route', label: '路线建议' },
  { id: 'escort', label: '志愿者陪行' },
]

const roleList = ['disabled', 'volunteer', 'admin'].map((id) => ({ id, label: ROLE_LABEL[id] }))

const visibleTabs = computed(() => {
  const allowed = ROLE_TABS[store.role] || ROLE_TABS.disabled
  return tabs.filter((t) => allowed.includes(t.id))
})

function setRole(id) {
  store.role = id
  const allowed = ROLE_TABS[id]
  if (!allowed.includes(tab.value)) tab.value = allowed[0]
}

function go(id, opts) {
  // 助手给出的地点 ID 属于示意校区，不能直接用于高新校区路网。
  routePrefill.value = id === 'route' && opts ? { ...opts, ts: Date.now() } : null
  tab.value = id
}

function onReset() {
  if (confirm('重置为初始演示数据？')) {
    resetDemo()
  }
}
</script>

<template>
  <header class="app-header">
    <div class="header-inner">
      <div class="brand">
        <div class="brand-mark">路路</div>
        <div>
          <div class="brand-title">校园路路通</div>
          <div class="brand-sub">校园无障碍服务 · 报障 · 出行 · 帮扶</div>
        </div>
      </div>
      <nav class="tabs">
        <button
          v-for="t in visibleTabs"
          :key="t.id"
          class="tab"
          :class="{ active: tab === t.id }"
          @click="go(t.id)"
        >
          {{ t.label }}
        </button>
      </nav>
      <div class="role-switch" aria-label="身份切换">
        <button
          v-for="r in roleList"
          :key="r.id"
          :class="{ active: store.role === r.id }"
          @click="setRole(r.id)"
        >
          {{ r.label }}
        </button>
      </div>
      <button class="btn btn-ghost btn-sm" @click="onReset">重置演示</button>
    </div>
  </header>

  <main class="container">
    <AgentPanel v-show="tab === 'agent'" @navigate="go" />
    <template v-if="tab === 'map' || (tab === 'route' && !routePrefill)">
      <h2 class="panel-title">{{ tab === 'map' ? '高新校区地图' : '高新校区导航' }}</h2>
      <p v-if="tab === 'map'" class="panel-sub">选择楼宇和楼层查看教室，或进入校内导航；教室边界为示意估算。点击「添加设施 / 设施管理」可提交或维护校内无障碍设施。</p>
      <p v-else class="panel-sub">在地图上选择起点和终点。残章导航会额外参考已标注的无障碍大门、电梯、楼宇入口和厕所。</p>
      <GaoxinMap :routing="tab === 'route'" @navigate="go" />
    </template>
    <TicketPanel v-show="tab === 'tickets'" />
    <button v-if="routePrefill" class="btn btn-ghost btn-sm" @click="go('route')">
      切换到高新校区导航
    </button>
    <details v-show="tab === 'route'" class="route-demo" :open="!!routePrefill">
      <summary>查看示意校区的设施故障绕行演示</summary>
      <RoutePanel :prefill="routePrefill" @navigate="go" />
    </details>
    <EscortPanel v-show="tab === 'escort'" />
  </main>
</template>

<style scoped>
.route-demo summary {
  margin: 20px 0;
  cursor: pointer;
  color: #87402a;
}
</style>
