<script setup>
// ยอดต้นทุน/กำไร ร้าน — ตารางผลประกอบการด้านตัวเงิน: ต้นทุนทบยอด (สะสมตั้งแต่เริ่ม) และกำไร แยกตาม วัน / เดือน / ปี
//   แสดงครั้งละ 10 แถว (ใหม่สุดก่อน) ที่เหลือกดเปลี่ยนหน้า → ดึงหน้านั้นจาก API (ยอดสะสมคิดจากทุกรอบที่ server ก่อนตัดหน้า)
import { computed, onMounted, ref, watch } from 'vue'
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
</script>

<template>
  <div class="cap">
    <div class="cap__head">
      <ChartLabel tag="ตาราง" tone="blue" title="ยอดต้นทุน/กำไร ร้าน" desc="ต้นทุนทบยอด = ต้นทุนสะสมตั้งแต่เริ่มใช้ระบบถึงสิ้นรอบนั้น (ซื้อยาง + ค่าคนงาน + ค่าขนส่ง + อื่น ๆ) · กำไร = ยอดบิลโรงงาน − ต้นทุนในรอบ" />
      <div class="seg seg--sm" role="tablist" aria-label="แสดงตาม">
        <button v-for="t in TABS" :key="t.v" type="button" role="tab" :class="{ on: unit === t.v }" :aria-selected="unit === t.v" @click="unit = t.v">{{ t.label }}</button>
      </div>
    </div>

    <p v-if="error" class="state state--error" role="alert">{{ error }} <button type="button" @click="load">ลองใหม่</button></p>
    <div v-if="data" class="cap__sum" :class="{ busy: loading }">
      <span>ต้นทุนทบยอดทั้งหมด <b>{{ formatMoney(data.totals.cost) }}</b></span>
      <span>รายรับทั้งหมด <b>{{ formatMoney(data.totals.revenue) }}</b></span>
      <span :class="data.totals.profit < 0 ? 'neg' : 'pos'">กำไรสะสม <b>{{ signed(data.totals.profit) }}</b></span>
    </div>

    <p v-if="data && !rows.length" class="state">ยังไม่มีรายการ</p>
    <p v-else-if="!data && loading" class="state">กำลังโหลด…</p>
    <div v-else-if="data" class="scroll-x" :class="{ busy: loading }">
      <table class="cap__tb">
        <thead>
          <tr>
            <th>{{ unit === 'day' ? 'วันที่' : unit === 'month' ? 'เดือน' : 'ปี' }}</th>
            <th class="r">ต้นทุนในรอบ</th>
            <th class="r">ต้นทุนทบยอด</th>
            <th class="r">รายรับ</th>
            <th class="r">กำไร</th>
            <th class="r">กำไรสะสม</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.key">
            <td class="k">{{ label(r.key) }}</td>
            <td class="r">{{ formatMoney(r.cost) }}</td>
            <td class="r strong">{{ formatMoney(r.cumCost) }}</td>
            <td class="r">{{ formatMoney(r.revenue) }}</td>
            <td class="r strong" :class="r.profit < 0 ? 'neg' : 'pos'">{{ signed(r.profit) }}</td>
            <td class="r" :class="r.cumProfit < 0 ? 'neg' : 'pos'">{{ signed(r.cumProfit) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination v-if="data && data.total > 0" :page="page" :total-pages="data.totalPages" :total="data.total" :page-size="PAGE_SIZE" :disabled="loading" @update:page="page = $event" />
    <p v-if="data && rows.length" class="cap__note">คิดตามวันที่เกิดรายการ: ซื้อยางวันหนึ่งแต่ขายอีกวัน วันที่ซื้อจะเห็นกำไรติดลบชั่วคราว — ดูเป็นเดือน/ปีจะตรงกว่า · แสดงเฉพาะรอบที่มีรายการ</p>
  </div>
</template>

<style scoped>
.cap { display: flex; flex-direction: column; gap: 10px; }
.cap__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: var(--radius-md); background: rgba(255, 255, 255, .75); border: 1px solid var(--slate-200); }
.seg button { padding: 5px 14px; border-radius: 9px; font-size: 12px; font-weight: 600; color: var(--slate-600); } .seg button:hover:not(.on) { background: var(--slate-100); } .seg button.on { background: var(--blue-600); color: #fff; box-shadow: var(--shadow-blue); }
.cap__sum { display: flex; flex-wrap: wrap; gap: 6px 22px; font-size: 12px; color: var(--slate-500); } .cap__sum b { color: var(--slate-900); font-size: 14px; font-variant-numeric: tabular-nums; margin-left: 4px; }
.pos b, .pos { color: #15803d; } .neg b, .neg { color: #dc2626; }
.scroll-x { overflow-x: auto; }
.cap__tb { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.cap__tb th { text-align: left; font-size: 11px; font-weight: 700; color: var(--slate-500); padding: 6px 10px; white-space: nowrap; border-bottom: 1px solid var(--slate-200); }
.cap__tb td { padding: 8px 10px; border-bottom: 1px solid var(--slate-100); white-space: nowrap; }
.r { text-align: right; } .k { font-weight: 700; color: var(--slate-900); } .strong { font-weight: 800; }
.cap__note { font-size: 11px; color: var(--slate-400); line-height: 1.5; }
.state { font-size: 13px; color: var(--slate-500); text-align: center; padding: 16px 0; } .state--error { color: #dc2626; } .state button { color: var(--blue-600); font-weight: 600; margin-left: 8px; }
.busy { opacity: .55; transition: opacity .15s; }
</style>
