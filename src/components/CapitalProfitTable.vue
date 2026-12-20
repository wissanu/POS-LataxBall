<script setup>
// ยอดต้นทุน/กำไร ร้าน — ตารางผลประกอบการด้านตัวเงิน แยก วัน / เดือน / ปี (แบ่งหน้าที่ server 10 แถว · ใหม่สุดก่อน)
//   ผูกกับ "วันที่ซื้อยาง" · ซื้อยาง/ต้นทุนทบยอด นับทุกใบที่ซื้อ (รวมที่ยังไม่ขาย)
//   รายรับ / กำไรขั้นต้น / ค่าใช้จ่าย / กำไรสุทธิ นับเฉพาะส่วนที่ "ขายจบแล้ว" (ส่งโรงงาน + ได้ยอดบิล) — ส่วนที่ยังไม่จบเป็นทุนค้าง ⏳ ไม่นับเป็นขาดทุน
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import ChartLabel from './ChartLabel.vue'
import Pagination from './Pagination.vue'
import { financeService } from '@/services/financeService'
import { getErrorMessage } from '@/services/http'
import { formatThaiDate } from '@/utils/dates'
import { formatMoney } from '@/utils/format'

const PAGE_SIZE = 10
const TABS = [{ v: 'day', label: 'วัน' }, { v: 'month', label: 'เดือน' }, { v: 'year', label: 'ปี' }]
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']

const unit = ref('day')
const page = ref(1)
const data = ref(null)
const loading = ref(false)
const error = ref('')
let req = 0

async function load() {
  const id = ++req
  loading.value = true; error.value = ''
  try {
    const res = await financeService.capital(unit.value, page.value, PAGE_SIZE)
    if (id !== req) return
    if (res.page > res.totalPages) { page.value = res.totalPages; return }
    data.value = res
  } catch (e) { if (id === req) error.value = getErrorMessage(e, 'โหลดยอดต้นทุน/กำไรไม่สำเร็จ') } finally { if (id === req) loading.value = false }
}
onMounted(load)
watch(unit, () => { data.value = null; if (page.value !== 1) page.value = 1; else load() })
watch(page, load)

const label = (k) => (unit.value === 'day' ? formatThaiDate(k) : unit.value === 'month' ? `${MONTHS[Number(k.slice(5, 7)) - 1]} ${Number(k.slice(0, 4)) + 543}` : `พ.ศ. ${Number(k) + 543}`)
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${formatMoney(Math.abs(v))}`
const rows = computed(() => data.value?.rows ?? [])
const t = computed(() => data.value?.totals)
const hasSettled = (r) => r.settledCost > 0 || r.revenue > 0 // รอบนี้มีส่วนที่ขายจบแล้วไหม
const tip = (r) => `ยังไม่ได้ขาย ${formatMoney(r.unsoldCost)} · รอยอดบิลโรงงาน ${formatMoney(r.awaitingCost)} — ยังไม่นับเป็นกำไรหรือขาดทุน`
</script>

<template>
  <div class="cap">
    <div class="cap__head">
      <ChartLabel tag="ตาราง" tone="blue" title="ยอดต้นทุน/กำไร ร้าน" desc="ต้นทุนทบยอด = ซื้อยางสะสมตั้งแต่เริ่ม (ทุกใบที่ซื้อ) · รายรับ/กำไรนับเฉพาะส่วนที่ขายจบแล้ว (ส่งโรงงาน + ได้ยอดบิล) ผูกกับวันที่ซื้อยาง" />
      <div class="seg seg--sm" role="tablist" aria-label="แสดงตาม">
        <button v-for="x in TABS" :key="x.v" type="button" role="tab" :class="{ on: unit === x.v }" :aria-selected="unit === x.v" @click="unit = x.v">{{ x.label }}</button>
      </div>
    </div>

    <p v-if="error" class="state state--error" role="alert">{{ error }} <button type="button" @click="load">ลองใหม่</button></p>
    <div v-if="t" class="cap__sum" :class="{ busy: loading }">
      <span>ต้นทุนทบยอด (ซื้อยางสะสม) <b>{{ formatMoney(t.cost) }}</b></span>
      <span class="grp"><AppIcon name="check" :size="13" /> ขายจบแล้ว: รายรับ <b>{{ formatMoney(t.revenue) }}</b> · กำไรสุทธิสะสม <b :class="t.net < 0 ? 'neg' : 'pos'">{{ signed(t.net) }}</b></span>
      <span v-if="t.openCost > 0.5" class="open" :title="`ยังไม่ได้ขาย ${formatMoney(t.unsoldCost)} · รอยอดบิลโรงงาน ${formatMoney(t.awaitingCost)}`"><AppIcon name="clock" :size="13" /> ทุนค้าง (ยังขายไม่จบ) <b>{{ formatMoney(t.openCost) }}</b> — ไม่นับเป็นขาดทุน</span>
      <span v-if="t.garden > 0" class="garden">กำไรสุทธิสวนพลอย (แยกบัญชี ไม่รวมกำไรร้าน) <b>{{ formatMoney(t.garden) }}</b></span>
    </div>

    <p v-if="data && !rows.length" class="state">ยังไม่มีรายการ</p>
    <p v-else-if="!data && loading" class="state">กำลังโหลด…</p>
    <div v-else-if="data" class="scroll-x" :class="{ busy: loading }">
      <table class="cap__tb">
        <thead>
          <tr>
            <th>{{ unit === 'day' ? 'วันที่ซื้อ' : unit === 'month' ? 'เดือนที่ซื้อ' : 'ปีที่ซื้อ' }}</th>
            <th>สถานะ</th>
            <th class="r">ซื้อยาง</th>
            <th class="r">ต้นทุนทบยอด</th>
            <th class="r">รายรับ <small>ขายจบแล้ว</small></th>
            <th class="r">กำไรขั้นต้น <small>ก่อนค่าใช้จ่าย</small></th>
            <th class="r">ค่าใช้จ่าย</th>
            <th class="r">กำไรสุทธิ <small>หลังค่าใช้จ่าย</small></th>
            <th class="r">กำไรสุทธิสะสม</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.key" :class="{ 'is-open': r.status === 'open' }">
            <td class="k">{{ label(r.key) }}</td>
            <td class="st">
              <span v-if="r.status === 'done'" class="badge badge--ok"><AppIcon name="check" :size="12" /> ขายจบ</span>
              <span v-else class="badge badge--open" :title="tip(r)"><AppIcon name="clock" :size="12" /> ค้าง {{ formatMoney(r.openCost) }}</span>
            </td>
            <td class="r">{{ formatMoney(r.purchase) }}</td>
            <td class="r strong">{{ formatMoney(r.cumCost) }}</td>
            <td class="r">{{ hasSettled(r) ? formatMoney(r.revenue) : '–' }}</td>
            <td class="r" :class="hasSettled(r) ? (r.gross < 0 ? 'neg' : 'pos') : 'dim'">{{ hasSettled(r) ? signed(r.gross) : '–' }}</td>
            <td class="r">{{ hasSettled(r) ? formatMoney(r.expenses) : '–' }}</td>
            <td class="r strong" :class="hasSettled(r) ? (r.net < 0 ? 'neg' : 'pos') : 'dim'">{{ hasSettled(r) ? signed(r.net) : 'รอขายจบ' }}</td>
            <td class="r" :class="r.cumNet < 0 ? 'neg' : 'pos'">{{ signed(r.cumNet) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination v-if="data && data.total > 0" :page="page" :total-pages="data.totalPages" :total="data.total" :page-size="PAGE_SIZE" :disabled="loading" @update:page="page = $event" />
    <p v-if="data && rows.length" class="cap__note">
      <span class="badge badge--ok"><AppIcon name="check" :size="11" /> ขายจบ</span> ยางของรอบนั้นส่งโรงงานและได้ยอดบิลครบ ·
      <span class="badge badge--open"><AppIcon name="clock" :size="11" /> ค้าง</span> ยังมียางรอขาย/รอยอดบิล — ส่วนที่ค้างไม่นับเป็นกำไรหรือขาดทุน (ไม่ใช่ขาดทุน) ·
      กำไรขั้นต้นตรงกับยอดรวมของบิลขายโรงงาน · ค่าใช้จ่ายรายวันนับตามสัดส่วนส่วนที่ขายจบ
    </p>
  </div>
</template>

<style scoped>
.cap { display: flex; flex-direction: column; gap: 10px; }
.cap__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: var(--radius-md); background: rgba(255, 255, 255, .75); border: 1px solid var(--slate-200); }
.seg button { padding: 5px 14px; border-radius: 9px; font-size: 12px; font-weight: 600; color: var(--slate-600); } .seg button:hover:not(.on) { background: var(--slate-100); } .seg button.on { background: var(--blue-600); color: #fff; box-shadow: var(--shadow-blue); }
.cap__sum { display: flex; flex-wrap: wrap; gap: 6px 22px; font-size: 12px; color: var(--slate-500); } .cap__sum b { color: var(--slate-900); font-size: 14px; font-variant-numeric: tabular-nums; margin-left: 4px; }
.cap__sum .grp { display: inline-flex; align-items: center; gap: 4px; color: #166534; } .cap__sum .open { display: inline-flex; align-items: center; gap: 4px; color: #b45309; } .cap__sum .garden { color: #92400e; }
.pos, .cap__sum b.pos { color: #15803d; } .neg, .cap__sum b.neg { color: #dc2626; } .dim { color: var(--slate-400); font-weight: 500; }
.scroll-x { overflow-x: auto; }
.cap__tb { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.cap__tb th { text-align: left; font-size: 11px; font-weight: 700; color: var(--slate-500); padding: 6px 10px; white-space: nowrap; border-bottom: 1px solid var(--slate-200); } .cap__tb th small { display: block; font-weight: 500; color: var(--slate-400); }
.cap__tb td { padding: 8px 10px; border-bottom: 1px solid var(--slate-100); white-space: nowrap; }
.cap__tb tr.is-open td { background: #fffbeb; }
.r { text-align: right; } .k { font-weight: 700; color: var(--slate-900); } .strong { font-weight: 800; }
.badge { display: inline-flex; align-items: center; gap: 3px; padding: 1px 9px; border-radius: 9999px; font-size: 11px; font-weight: 700; border: 1px solid; }
.badge--ok { background: #f0fdf4; color: #15803d; border-color: #bbf7d0; } .badge--open { background: var(--amber-50); color: #b45309; border-color: #fcd34d; cursor: help; }
.cap__note { font-size: 11px; color: var(--slate-400); line-height: 1.9; }
.state { font-size: 13px; color: var(--slate-500); text-align: center; padding: 16px 0; } .state--error { color: #dc2626; } .state button { color: var(--blue-600); font-weight: 600; margin-left: 8px; }
.busy { opacity: .55; transition: opacity .15s; }
</style>
