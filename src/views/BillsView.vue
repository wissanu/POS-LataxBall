<script setup>
// บิล: บิลขายโรงงาน (1 เที่ยวขนส่ง = 1 บิล เลขที่ SAL-วันที่ขาย-เที่ยว) อ้างอิงว่ายางซื้อมาวันไหน ราคาวันนั้นเท่าไร
//   ขายวันที่ 9 แต่ยางซื้อวันที่ 3,4,5 → ค้นวันที่ 3 / 4 / 5 (ค้นตาม "วันที่ซื้อยาง") เจอบิลรวบยอดใบเดียวกัน
//   แผง "สรุปกำไร" (สรุปยอดวันนี้ + สรุปยอดงบดุล) อยู่ที่หน้านี้ เพราะเป็นเรื่องของบิลขายโรงงาน
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import DailyProfitPanel from '@/components/DailyProfitPanel.vue'
import Pagination from '@/components/Pagination.vue'
import PendingBills from '@/components/PendingBills.vue'
import SaleCustomers from '@/components/SaleCustomers.vue'
import { billsService } from '@/services/billsService'
import { getErrorMessage } from '@/services/http'
import { bangkokDate, formatThaiDate, monthStart } from '@/utils/dates'
import { productLabel } from '@/utils/finance'
import { formatKg, formatMoney, formatNumber } from '@/utils/format'

const today = bangkokDate()
const PRESETS = [
  { v: 'today', label: 'วันนี้', from: () => today },
  { v: 'month', label: 'เดือนนี้', from: () => monthStart(today) },
]
const preset = ref('month')
const range = reactive({ from: monthStart(today), to: today })
const basis = ref('buy') // buy = ค้นตามวันที่ซื้อยาง · sale = ค้นตามวันที่ขายให้โรงงาน
const q = ref('')
// แบ่งหน้าที่ server: ตาราง "วันที่ซื้อยาง" และ "บิลขายโรงงาน" ดึงทีละ 10 แถว — เลือกหน้าไหนดึงหน้านั้นจาก API
const PAGE_SIZE = 10
const daysData = ref(null)
const salesData = ref(null)
const dayPage = ref(1)
const salePage = ref(1)
const loadingDays = ref(false)
const loadingSales = ref(false)
const error = ref('')
const open = ref(new Set())
let timer = null; let reqD = 0; let reqS = 0
const loading = computed(() => loadingDays.value || loadingSales.value)

function pick(p) { preset.value = p.v; range.from = p.from(); range.to = today }
const rangeError = computed(() => (!range.from || !range.to ? 'เลือกช่วงวันที่' : range.from > range.to ? 'วันเริ่มต้นต้องไม่เกินวันสิ้นสุด' : ''))

const params = (page) => ({ from: range.from, to: range.to, basis: basis.value, q: q.value.trim() || undefined, page, pageSize: PAGE_SIZE })
async function loadDays() {
  if (rangeError.value) return
  const id = ++reqD
  loadingDays.value = true
  try {
    const res = await billsService.days(params(dayPage.value))
    if (id !== reqD) return
    if (res.page > res.totalPages) { dayPage.value = res.totalPages; return }
    daysData.value = res; error.value = ''
  } catch (e) { if (id === reqD) error.value = getErrorMessage(e, 'โหลดวันที่ซื้อยางไม่สำเร็จ') } finally { if (id === reqD) loadingDays.value = false }
}
async function loadSales() {
  if (rangeError.value) return
  const id = ++reqS
  loadingSales.value = true
  try {
    const res = await billsService.sales(params(salePage.value))
    if (id !== reqS) return
    if (res.page > res.totalPages) { salePage.value = res.totalPages; return }
    salesData.value = res; error.value = ''
  } catch (e) { if (id === reqS) error.value = getErrorMessage(e, 'โหลดบิลขายโรงงานไม่สำเร็จ') } finally { if (id === reqS) loadingSales.value = false }
}
const load = () => { loadDays(); loadSales() }
// เปลี่ยนตัวกรอง → กลับหน้า 1 ของทั้งสองตาราง · เปลี่ยนหน้า → ดึงเฉพาะตารางนั้น
function resetAndLoad() { dayPage.value = 1; salePage.value = 1; load() }
onMounted(load)
watch([() => range.from, () => range.to, basis], resetAndLoad)
watch(q, () => { clearTimeout(timer); timer = setTimeout(resetAndLoad, 300) })
watch(dayPage, loadDays)
watch(salePage, loadSales)
onBeforeUnmount(() => clearTimeout(timer))

const sales = computed(() => salesData.value?.rows ?? [])
const days = computed(() => daysData.value?.rows ?? [])
const toggle = (id) => { const s = new Set(open.value); s.has(id) ? s.delete(id) : s.add(id); open.value = s }
// กดเลขบิลที่อ้างถึง → กรองตารางบิลขายให้เหลือบิลนั้น (บิลอาจอยู่คนละหน้า) · ล้างได้ที่ช่องค้นหา
function focusSale(no) { q.value = no; document.getElementById('sales-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
const dayFmt = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short' })
const sd = (d) => dayFmt.format(new Date(`${d}T00:00:00`))
const matched = (s, d) => s.matchedDates.includes(d)
// ขายต่อวัน / ยางค้างคืน: นับจำนวนคืนจาก (วันที่ขาย − วันที่ซื้อยางต้นทาง) ของแต่ละกอง — ซื้อและขายวันเดียวกัน = 0 คืน
const nightsOf = (saleDate, buyDate) => Math.round((new Date(`${saleDate}T00:00:00Z`) - new Date(`${buyDate}T00:00:00Z`)) / 86400000)
function holdOf(s) {
  if (!s.sources.length) return null // เที่ยวเก่าที่ไม่ได้ระบุยางต้นทาง: บอกไม่ได้
  const ns = s.sources.map((x) => Math.max(0, nightsOf(s.saleDate, x.date)))
  const max = Math.max(...ns), min = Math.min(...ns)
  if (max === 0) return { kind: 'day', text: 'ขายต่อวัน' }
  return { kind: 'night', text: `ยางค้างคืน · ${min === max ? `${max} คืน` : `${min}–${max} คืน`}`, mixed: min === 0 }
}
const nightsLabel = (s, d) => { const n = nightsOf(s.saleDate, d); return n > 0 ? ` · ${n} คืน` : ' · วันเดียวกัน' }
const billTotal = computed(() => ({
  count: salesData.value?.total ?? 0,
  amount: sales.value.reduce((a, s) => a + (s.factoryAmount ?? 0), 0),
  profit: sales.value.reduce((a, s) => a + (s.profit ?? 0), 0),
}))
</script>

<template>
  <section class="bills">
    <header class="head">
      <div>
        <h1>บิล</h1>
        <p>บิลขายโรงงานอ้างอิงวันที่ซื้อยางและราคารับซื้อของวันนั้น · ขายรวมหลายวันก็ค้นเจอจากวันที่ซื้อ</p>
      </div>
    </header>

    <!-- รอจัดการบิล: วันไหนยังค้างบิล (ย่อไว้ กางเอง) + ประมาณการบิลที่ยังไม่ได้ขาย · กรอกบิลโรงงานที่ได้ช้าได้ตรงนี้ -->
    <PendingBills @changed="load" />

    <!-- สรุปกำไร: แสดงเฉพาะสรุปยอดงบดุล (ภาพรวมแบบ dashboard) -->
    <DailyProfitPanel class="pp" balance-only default-open />

    <div class="filters">
      <div class="seg" role="group" aria-label="ค้นตามวันที่">
        <button type="button" :class="{ on: basis === 'buy' }" :aria-pressed="basis === 'buy'" @click="basis = 'buy'">ค้นตามวันที่ซื้อยาง</button>
        <button type="button" :class="{ on: basis === 'sale' }" :aria-pressed="basis === 'sale'" @click="basis = 'sale'">ค้นตามวันที่ขาย</button>
      </div>
      <div class="seg" role="group" aria-label="ช่วงวัน">
        <button v-for="p in PRESETS" :key="p.v" type="button" :class="{ on: preset === p.v }" @click="pick(p)">{{ p.label }}</button>
      </div>
      <label class="d"><span>ตั้งแต่</span><input v-model="range.from" type="date" :max="today" @input="preset = 'custom'" /></label>
      <label class="d"><span>ถึง</span><input v-model="range.to" type="date" :max="today" @input="preset = 'custom'" /></label>
      <label class="s"><AppIcon name="search" :size="14" /><input v-model="q" type="search" placeholder="ค้นเลขบิลขาย เช่น SAL-20261109" aria-label="ค้นเลขบิลขาย" /></label>
      <span v-if="rangeError" class="err">{{ rangeError }}</span>
    </div>
    <p class="hint">{{ basis === 'buy' ? 'แสดงบิลขายโรงงานที่มียางซื้อในช่วงวันที่เลือก (แม้ขายวันอื่น) และสรุปแต่ละวันที่ซื้อ' : 'แสดงบิลขายโรงงานที่ขายในช่วงวันที่เลือก และวันที่ซื้อยางที่บิลเหล่านั้นอ้างถึง' }}</p>

    <p v-if="error" class="err" role="alert">{{ error }} <button type="button" @click="load">ลองใหม่</button></p>

    <div class="grid" :class="{ busy: loading }">
      <!-- รายวันที่ซื้อยาง -->
      <section class="panel">
        <h2>วันที่ซื้อยาง <small>ซื้อเท่าไร · ขายให้โรงงานแล้วหรือยัง</small></h2>
        <p v-if="daysData && !days.length" class="empty">ไม่มียางที่ซื้อในช่วงนี้</p>
        <table v-else-if="days.length" class="tb">
          <thead><tr><th>วันที่ซื้อ</th><th class="r">ใบ</th><th class="r">ก้อนถ้วย</th><th class="r">ขี้ฟอง</th><th class="r">ต้นทุน</th><th>ยังรอขาย</th><th>บิลขายที่อ้างถึง</th></tr></thead>
          <tbody>
            <tr v-for="d in days" :key="d.date">
              <td>
                <b>{{ formatThaiDate(d.date) }}</b>
                <span v-if="d.leftCupKg + d.leftFoamKg > 0.004" class="dstat dstat--open" :title="`ยังมียางรอขาย ${formatNumber(d.leftCupKg + d.leftFoamKg)} กก. — ยังไม่เสร็จสิ้นการขาย`"><AppIcon name="clock" :size="11" /> ยังไม่ขายจบ</span>
                <span v-else class="dstat dstat--ok" title="ยางของวันนี้ขายให้โรงงานครบแล้ว"><AppIcon name="check" :size="11" /> ขายครบ</span>
              </td>
              <td class="r">{{ d.bills }}</td>
              <td class="r">{{ formatNumber(d.cupKg) }}</td>
              <td class="r">{{ d.foamKg > 0 ? formatNumber(d.foamKg) : '–' }}</td>
              <td class="r">{{ formatMoney(d.amount) }}</td>
              <td>
                <template v-if="d.waitingSameDay || d.waitingOvernight">
                  <span v-if="d.waitingSameDay" class="chip">ขายต่อวัน {{ d.waitingSameDay }} ใบ</span>
                  <span v-if="d.waitingOvernight" class="chip chip--night">ค้างคืน {{ d.waitingOvernight }} ใบ</span>
                  <small class="left">เหลือ {{ formatKg(d.leftCupKg) }}<template v-if="d.leftFoamKg > 0"> + ขี้ฟอง {{ formatKg(d.leftFoamKg) }}</template></small>
                </template>
                <span v-else class="chip chip--ok">ขายหมดแล้ว</span>
              </td>
              <td>
                <button v-for="b in d.saleBills" :key="b.id" type="button" class="link" @click="focusSale(b.no)">{{ b.no }}</button>
                <span v-if="!d.saleBills.length" class="muted">–</span>
              </td>
            </tr>
          </tbody>
        </table>
        <Pagination v-if="daysData && daysData.total > 0" :page="dayPage" :total-pages="daysData.totalPages" :total="daysData.total" :page-size="PAGE_SIZE" :disabled="loadingDays" @update:page="dayPage = $event" />
      </section>

      <!-- บิลขายโรงงาน -->
      <section id="sales-panel" class="panel">
        <h2>บิลขายโรงงาน <small v-if="sales.length">{{ billTotal.count }} บิล · หน้านี้: ยอดบิล {{ formatMoney(billTotal.amount) }} · กำไรขั้นต้น {{ formatMoney(billTotal.profit) }}</small></h2>
        <p v-if="salesData && !sales.length" class="empty">ไม่พบบิลขายโรงงานในช่วงนี้{{ basis === 'buy' ? ' (ลองค้นตามวันที่ขาย หรือเที่ยวที่ยังไม่ได้เลือกยางต้นทางจะค้นเจอเฉพาะตามวันที่ขาย)' : '' }}</p>
        <ul class="sales">
          <li v-for="s in sales" :id="`bill-${s.id}`" :key="s.id" class="sale">
            <button type="button" class="sale__head" :aria-expanded="open.has(s.id)" @click="toggle(s.id)">
              <span class="chev" :class="{ up: open.has(s.id) }">▸</span>
              <b class="no">{{ s.no }}</b>
              <span class="when">ขาย {{ formatThaiDate(s.saleDate) }} · เที่ยวที่ {{ s.tripNo }}<template v-if="s.productType === 'FOAM'"> · <em>ขี้ฟอง</em></template></span>
              <span v-if="holdOf(s)" class="hold" :class="`hold--${holdOf(s).kind}`" :title="holdOf(s).mixed ? 'มียางที่ซื้อวันเดียวกับวันขายปนอยู่ด้วย' : undefined">{{ holdOf(s).text }}</span>
              <span class="src">
                <template v-if="s.sources.length"><span v-for="x in s.sources" :key="x.date" class="schip" :class="{ hit: matched(s, x.date) && basis === 'buy' }">ซื้อ {{ sd(x.date) }}{{ nightsLabel(s, x.date) }}</span></template>
                <span v-else class="muted">ไม่ได้ระบุยางต้นทาง</span>
              </span>
              <span class="num">ยอดบิล <b>{{ s.factoryAmount != null ? formatMoney(s.factoryAmount) : 'รอบิล' }}</b></span>
              <span class="num" :class="{ neg: s.profit != null && s.profit < 0 }">กำไรขั้นต้น <b>{{ s.profit != null ? formatMoney(s.profit) : '–' }}</b></span>
            <span v-if="(s.gardenAmount ?? 0) > 0" class="num num--garden" title="ส่วนของสวนที่หักไว้ — บัญชีสวน ไม่รวมในกำไรขั้นต้นของร้าน">กำไรสุทธิสวนพลอย <b>{{ formatMoney(s.gardenAmount) }}</b></span>
            </button>

            <div v-if="open.has(s.id)" class="sale__body">
              <p class="meta">ส่ง {{ formatKg(s.shippedKg) }} → โรงงานชั่งได้ {{ formatKg(s.factoryNetKg) }} (สูญเสีย {{ formatNumber(s.lossPct) }}%)<template v-if="s.factoryPricePerKg"> · ราคาโรงงาน {{ formatMoney(s.factoryPricePerKg) }}/กก.<template v-if="s.factoryDrcPct != null"> ยางแห้ง · DRC {{ formatNumber(s.factoryDrcPct) }}%</template></template> · {{ productLabel(s.productType) }}<template v-if="s.buyDrcPct != null"> · DRC ตอนซื้อ {{ formatNumber(s.buyDrcPct) }}% (ยางแห้ง {{ formatKg(s.dryKg) }})</template></p>
              <SaleCustomers v-if="!s.legacy" :sale-id="s.id" />
              <p v-if="s.legacy" class="muted">เที่ยวนี้บันทึกโดยไม่ได้เลือกยางต้นทาง — ต้นทุนคิดแบบเข้าก่อนออกก่อนในสรุปกำไร (ดูได้ที่แผงสรุปกำไร › สรุปยอดงบดุล)</p>
              <table v-else class="tb tb--in">
                <thead><tr><th>ยางที่ซื้อวันที่</th><th class="r">ค้าง</th><th class="r">ใบ</th><th class="r">ก้อนถ้วย</th><th class="r">ขี้ฟอง</th><th class="r">ต้นทุน</th><th class="r">เฉลี่ย/กก.</th><th>ราคารับซื้อวันนั้น (เกรด @ ราคา · กก.)</th></tr></thead>
                <tbody>
                  <tr v-for="x in s.sources" :key="x.date" :class="{ hit: matched(s, x.date) && basis === 'buy' }">
                    <td><b>{{ formatThaiDate(x.date) }}</b></td>
                    <td class="r"><span class="hold" :class="nightsOf(s.saleDate, x.date) > 0 ? 'hold--night' : 'hold--day'">{{ nightsOf(s.saleDate, x.date) > 0 ? `${nightsOf(s.saleDate, x.date)} คืน` : 'วันเดียวกัน' }}</span></td>
                    <td class="r">{{ x.bills }}</td>
                    <td class="r">{{ formatNumber(x.cupKg) }}</td>
                    <td class="r">{{ x.foamKg > 0 ? formatNumber(x.foamKg) : '–' }}</td>
                    <td class="r">{{ formatMoney(x.cost) }}</td>
                    <td class="r">{{ formatMoney(x.avgPrice) }}</td>
                    <td class="lines"><span v-for="l in x.lines" :key="l.grade + l.price" class="ln">{{ l.grade }} @{{ formatNumber(l.price) }} · {{ formatNumber(l.kg) }} กก.</span></td>
                  </tr>
                </tbody>
                <tfoot><tr><td colspan="5">รวมต้นทุนยางที่ขาย</td><td class="r"><b>{{ formatMoney(s.cost) }}</b></td><td colspan="2" class="r">ยอดบิล {{ s.factoryAmount != null ? formatMoney(s.factoryAmount) : '–' }} → กำไรขั้นต้น <b>{{ s.profit != null ? formatMoney(s.profit) : '–' }}</b></td></tr></tfoot>
              </table>
            </div>
          </li>
        </ul>
        <Pagination v-if="salesData && salesData.total > 0" :page="salePage" :total-pages="salesData.totalPages" :total="salesData.total" :page-size="PAGE_SIZE" :disabled="loadingSales" @update:page="salePage = $event" />
      </section>
    </div>
  </section>
</template>

<style scoped>
.dstat { display: inline-flex; align-items: center; gap: 3px; margin-left: 8px; padding: 0 8px; border-radius: 9999px; font-size: 10.5px; font-weight: 700; border: 1px solid; vertical-align: middle; } .dstat--ok { background: #f0fdf4; color: #15803d; border-color: #bbf7d0; } .dstat--open { background: var(--amber-50); color: #b45309; border-color: #fcd34d; }
.num--garden { color: #92400e; } .num--garden b { color: #b45309; }
.bills { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; overflow-y: auto; padding-bottom: 12px; }
.head h1 { font-size: 28px; font-weight: 800; letter-spacing: -.5px; color: var(--slate-900); } .head p { font-size: 12px; color: var(--slate-500); margin-top: 2px; }
.pp { margin-top: 0; }
.filters { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; }
.seg { display: inline-flex; gap: 2px; padding: 3px; border: 1px solid var(--slate-200); border-radius: var(--radius-md); background: #fff; }
.seg button { padding: 6px 12px; border-radius: 9px; font-size: 12px; font-weight: 600; color: var(--slate-500); } .seg button.on { background: var(--blue-50); color: var(--blue-700); font-weight: 700; }
.d { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--slate-500); } .d input, .s input { height: 32px; padding: 0 10px; border: 1px solid var(--slate-200); border-radius: 10px; font: inherit; font-size: 12px; color: var(--slate-800); background: #fff; }
.s { display: inline-flex; align-items: center; gap: 6px; color: var(--slate-400); } .s input { width: 230px; }
.hint { font-size: 11px; color: var(--slate-500); } .err { font-size: 12px; color: #dc2626; } .err button { color: var(--blue-600); font-weight: 600; margin-left: 8px; }
.grid { display: flex; flex-direction: column; gap: 12px; transition: opacity .15s; } .grid.busy { opacity: .6; }
.panel { background: #fff; border: 1px solid var(--slate-100); border-radius: var(--radius-md); padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.panel h2 { font-size: 14px; font-weight: 800; color: var(--slate-900); } .panel h2 small { font-weight: 500; font-size: 11px; color: var(--slate-500); margin-left: 8px; }
.empty { font-size: 12px; color: var(--slate-500); padding: 6px 0; } .muted { color: var(--slate-400); font-size: 12px; }
.tb { width: 100%; border-collapse: collapse; font-size: 12px; } .tb th { text-align: left; padding: 6px 10px; font-size: 11px; color: var(--slate-500); background: var(--slate-50); white-space: nowrap; }
.tb td { padding: 6px 10px; border-top: 1px solid var(--slate-100); color: var(--slate-800); font-variant-numeric: tabular-nums; vertical-align: top; } .tb .r { text-align: right; }
.tb tfoot td { background: var(--slate-50); font-size: 12px; } .tb tr.hit td { background: #fefce8; }
.chip { padding: 2px 10px; border-radius: 9999px; font-size: 11px; font-weight: 700; background: var(--blue-50); color: var(--blue-700); border: 1px solid var(--blue-100); margin-right: 4px; white-space: nowrap; }
.chip--night { background: #f5f3ff; color: #6d28d9; border-color: #c4b5fd; } .chip--ok { background: #f0fdf4; color: #15803d; border-color: #86efac; } .left { margin-left: 4px; color: var(--slate-400); }
.link { margin-right: 8px; font-size: 11px; font-weight: 700; color: var(--blue-700); text-decoration: underline; }
.sales { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.sale { border: 1px solid var(--slate-100); border-radius: var(--radius-md); background: var(--slate-50); overflow: hidden; transition: box-shadow .2s; } .sale.focus { box-shadow: 0 0 0 2px var(--blue-600); }
.sale__head { width: 100%; display: flex; align-items: center; gap: 8px 14px; flex-wrap: wrap; padding: 10px 14px; text-align: left; font-size: 12px; color: var(--slate-600); }
.chev { display: inline-block; font-size: 10px; transition: transform .15s; } .chev.up { transform: rotate(90deg); }
.no { font-size: 13px; color: var(--slate-900); } .when em { font-style: normal; color: var(--amber-700); font-weight: 700; }
.src { display: inline-flex; gap: 4px; flex-wrap: wrap; } .schip { padding: 1px 8px; border-radius: 9999px; font-size: 11px; font-weight: 600; background: #f5f3ff; color: #6d28d9; border: 1px solid #c4b5fd; } .schip.hit { background: #fef9c3; color: #854d0e; border-color: #fde047; }
.num { margin-left: auto; } .num + .num { margin-left: 0; } .num b { color: var(--slate-900); font-variant-numeric: tabular-nums; } .num.neg b { color: #dc2626; }
.sale__body { padding: 4px 14px 12px; display: flex; flex-direction: column; gap: 8px; background: #fff; border-top: 1px solid var(--slate-100); }
.meta { font-size: 12px; color: var(--slate-600); } .lines { display: flex; flex-wrap: wrap; gap: 4px; } .ln { padding: 1px 8px; border-radius: 6px; background: var(--slate-50); border: 1px solid var(--slate-100); font-size: 11px; white-space: nowrap; }
.tb--in { border: 1px solid var(--slate-100); border-radius: 8px; overflow: hidden; }
.hold { display: inline-block; padding: 2px 10px; border-radius: 9999px; font-size: 11px; font-weight: 700; white-space: nowrap; border: 1px solid; }
.hold--day { background: var(--blue-50); color: var(--blue-700); border-color: #93c5fd; }
.hold--night { background: #f5f3ff; color: #6d28d9; border-color: #c4b5fd; }
</style>
