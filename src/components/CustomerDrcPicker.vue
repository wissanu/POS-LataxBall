<script setup>
// ค้นหาลูกค้าที่เคยขายและมี DRC% (ข้อมูลเดียวกับหน้า "ข้อมูลลูกค้า") → เลือกแล้วตั้งเป็นลูกค้าของออเดอร์นี้ + แสดง DRC%
// และระบบจะกรองราคาเกรดยางก้อนถ้วยให้เหลือเฉพาะเกรดที่ได้กำไรแน่ ๆ (ดู stores/profitFilter.js)
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useCartStore } from '@/stores/cart'
import { useMemberStore } from '@/stores/members'
import { useProfitFilterStore } from '@/stores/profitFilter'
import { orderService } from '@/services/orderService'
import { useToast } from '@/composables/useToast'
import { formatNumber } from '@/utils/format'

const cart = useCartStore()
const members = useMemberStore()
const pf = useProfitFilterStore()
const toast = useToast()
const uid = useId()

const text = ref('')
const open = ref(false)
const loading = ref(false)
const results = ref([])
const failed = ref(false)
const active = ref(0)
const root = ref(null)
let timer = null; let seq = 0

onMounted(() => { members.load(); document.addEventListener('pointerdown', onOutside) })
onBeforeUnmount(() => { clearTimeout(timer); document.removeEventListener('pointerdown', onOutside) })
const onOutside = (e) => { if (root.value && !root.value.contains(e.target)) open.value = false }

async function search() {
  const id = ++seq
  loading.value = true; failed.value = false
  try {
    const r = await orderService.customersDrc(text.value.trim())
    if (id === seq) { results.value = r.customers; active.value = 0 }
  } catch { if (id === seq) { results.value = []; failed.value = true } } finally { if (id === seq) loading.value = false }
}
watch(text, () => { clearTimeout(timer); if (open.value) timer = setTimeout(search, 250) })
function openList() { open.value = true; search() }

const TYPE = { member: 'ลูกค้าประจำ', general: 'ทั่วไป', garden: 'สวน' }
const CONF = { none: '', low: 'ข้อมูลน้อย', mid: 'พอใช้', high: 'น่าเชื่อถือ' }

async function pick(c) {
  if (c.type === 'member') {
    await members.load()
    const m = members.items.find((x) => x.no === c.memberNo)
    if (!m) return toast.error('ไม่พบลูกค้าประจำรายนี้ในทะเบียน')
    cart.customerType = 'member'; cart.memberId = m.id; cart.customerName = ''
  } else {
    cart.customerType = c.type; cart.memberId = null; cart.customerName = c.name
  }
  open.value = false; text.value = ''
}
function clear() { cart.customerType = 'general'; cart.memberId = null; cart.customerName = ''; text.value = '' }
function onKey(e) {
  if (!open.value && (e.key === 'ArrowDown' || e.key === 'Enter')) { e.preventDefault(); return openList() }
  if (!open.value) return
  if (e.key === 'ArrowDown') { e.preventDefault(); active.value = Math.min(active.value + 1, results.value.length - 1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); active.value = Math.max(active.value - 1, 0) }
  else if (e.key === 'Enter') { e.preventDefault(); const c = results.value[active.value]; if (c) pick(c) }
  else if (e.key === 'Escape') open.value = false
}

const picked = computed(() => pf.customerReady)
const pickedName = computed(() => (cart.customerType === 'member' ? cart.member?.name : cart.cleanName))
</script>

<template>
  <div ref="root" class="cp">
    <label :for="`${uid}-in`">ลูกค้า <small>ที่เคยขาย · มี DRC%</small></label>

    <div v-if="picked" class="cp__pill" role="status">
      <span class="cp__who"><b>{{ pickedName }}</b> <i>{{ TYPE[cart.customerType] }}</i></span>
      <span v-if="pf.est?.drcPct != null" class="cp__drc" :class="{ 'cp__drc--shop': pf.est.basis !== 'CUSTOMER' }">DRC {{ formatNumber(pf.est.drcPct) }}%</span>
      <span v-else class="cp__drc cp__drc--shop">กำลังคำนวณ…</span>
      <button type="button" class="cp__x" aria-label="ล้างลูกค้า" @click="clear">×</button>
    </div>
    <p v-if="picked && pf.maxBuyPrice != null" class="cp__cap">เกณฑ์รายคนที่ตั้งไว้: รับซื้อไม่เกิน <b>{{ formatNumber(pf.maxBuyPrice) }}</b> บาท/กก. (เขียว “เกณฑ์ทดลอง” · เกินจากนี้ แดง “เกณฑ์เฝ้าระวัง”)</p>
    <p v-if="picked && pf.est && pf.est.basis !== 'CUSTOMER'" class="cp__hint">ยังไม่มีประวัติ DRC ของลูกค้ารายนี้ — ใช้ค่าเฉลี่ยร้าน ({{ formatNumber(pf.est.drcPct) }}%) คำนวณกำไรให้ตามค่านี้</p>
    <p v-else-if="picked && pf.est && pf.est.basis === 'CUSTOMER'" class="cp__hint">DRC% ตามหน้าข้อมูลลูกค้า{{ CONF[pf.est.confidence] ? ` · ${CONF[pf.est.confidence]}` : '' }}{{ pf.est.lots ? ` · จาก ${pf.est.lots} บิลโรงงาน` : '' }}</p>

    <div v-if="!picked" class="cp__box">
      <input :id="`${uid}-in`" v-model="text" type="search" autocomplete="off" placeholder="พิมพ์ชื่อลูกค้า…" role="combobox" :aria-expanded="open" :aria-controls="`${uid}-list`" @focus="openList" @input="open = true" @keydown="onKey" />
      <ul v-if="open" :id="`${uid}-list`" class="cp__list" role="listbox">
        <li v-if="loading" class="cp__empty">กำลังค้นหา…</li>
        <li v-else-if="failed" class="cp__empty">ค้นหาไม่สำเร็จ</li>
        <li v-else-if="!results.length" class="cp__empty">ไม่พบลูกค้าที่เคยขายและมี DRC%</li>
        <template v-else>
          <li v-for="(c, i) in results" :key="c.key" role="option" :aria-selected="i === active" :class="{ on: i === active }" @pointerenter="active = i" @mousedown.prevent="pick(c)">
            <span class="n"><b>{{ c.name }}</b><small>{{ c.memberNo ? `${c.memberNo} · ` : '' }}{{ TYPE[c.type] }}</small></span>
            <span class="d">{{ formatNumber(c.drcPct) }}%</span>
          </li>
        </template>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.cp { position: relative; display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; border-radius: var(--radius-md); background: #fff; border: 1px solid var(--slate-200); min-width: 270px; flex: 0 1 340px; max-width: 420px; }
.cp > label { font-size: 12px; font-weight: 700; color: var(--slate-800); } .cp > label small { font-weight: 500; color: var(--slate-400); margin-left: 4px; }
.cp__box { position: relative; }
.cp__box input { width: 100%; height: 32px; padding: 0 10px; border: 1px solid var(--slate-200); border-radius: 9px; font: inherit; font-size: 14px; background: #fff; }
.cp__list { position: absolute; z-index: 30; left: 0; right: 0; top: calc(100% + 4px); margin: 0; padding: 4px; list-style: none; max-height: 300px; overflow: auto; background: #fff; border: 1px solid var(--slate-200); border-radius: 12px; box-shadow: 0 14px 30px -12px rgba(15, 23, 42, .35); }
.cp__list li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 10px; border-radius: 8px; cursor: pointer; }
.cp__list li.on { background: var(--blue-50); }
.cp__empty { color: var(--slate-500); font-size: 12px; cursor: default !important; }
.n { display: flex; flex-direction: column; min-width: 0; } .n b { font-size: 13px; color: var(--slate-900); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .n small { font-size: 10.5px; color: var(--slate-500); }
.d { font-size: 13px; font-weight: 800; color: var(--blue-700); font-variant-numeric: tabular-nums; }
.cp__pill { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 6px 0 10px; border-radius: 9px; background: var(--blue-50); border: 1px solid var(--blue-100); }
.cp__who { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; } .cp__who i { font-style: normal; font-size: 10.5px; color: var(--slate-500); margin-left: 4px; }
.cp__drc { margin-left: 18px; font-size: 13px; font-weight: 800; color: var(--blue-700); font-variant-numeric: tabular-nums; white-space: nowrap; } .cp__drc--shop { color: var(--slate-500); font-weight: 600; }
.cp__x { margin-left: auto; width: 22px; height: 22px; border-radius: 9999px; font-size: 15px; line-height: 1; color: var(--slate-500); } .cp__x:hover { background: #fff; color: #dc2626; }
.cp__cap { font-size: 11px; color: #92400e; background: var(--amber-50); border-radius: 8px; padding: 3px 8px; line-height: 1.5; } .cp__cap b { color: #78350f; }
.cp__hint { font-size: 11px; color: var(--slate-500); line-height: 1.4; }
</style>
