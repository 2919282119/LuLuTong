<script setup>
import { computed, ref } from 'vue'
import AgentPanel from './components/AgentPanel.vue'
import GaoxinMap from './components/GaoxinMap.vue'
import TicketPanel from './components/TicketPanel.vue'
import RoutePanel from './components/RoutePanel.vue'
import EscortPanel from './components/EscortPanel.vue'
import { store, resetDemo, ROLE_TABS, ROLE_LABEL } from './store.js'

const tab = ref('agent')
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
  if (id === 'route' && opts) routePrefill.value = { ...opts, ts: Date.now() }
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
        <div class="brand-mark">无碍</div>
        <div>
          <div class="brand-title">无碍校园</div>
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
    <template v-if="tab === 'map'">
      <h2 class="panel-title">高新校区地图</h2>
      <p class="panel-sub">选择楼宇和楼层，在地图上查看教室位置。教室边界根据教务处示意图估算，仅供参考。</p>
      <GaoxinMap />
    </template>
    <TicketPanel v-show="tab === 'tickets'" />
    <RoutePanel v-show="tab === 'route'" :prefill="routePrefill" @navigate="go" />
    <EscortPanel v-show="tab === 'escort'" />
  </main>
</template>
