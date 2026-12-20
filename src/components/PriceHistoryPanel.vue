<script setup>
// ประวัติราคายาง (ย่อ/ขยายได้) — ราคาที่ระบบเก็บไว้เอง 3 ชนิด + ราคากลาง กยท. เทียบ:
//   ราคาโรงงานที่ตั้ง (หน้ารับออเดอร์ใหม่) · ตลาดกลางระยอง · โรงงานตะวันออกที่คาด (การ์ดราคาตลาด จ.จันทบุรี)
//   ก) กราฟเทียบรายวัน/สัปดาห์/เดือน/ไตรมาส/ฤดู/ปี (แถบสีพื้น = ฤดู)  ข) ตารางสรุปตามช่วง  ค) บันทึกรายวัน (เวลาที่ดึงล่าสุด · วันที่ดึง)
//   ง) แนวโน้ม · ราคาปรากฏช่วงกี่โมง · โรงงานน่าจะอ้างอิงราคาไหน
import { computed, onMounted, reactive, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import Pagination from './Pagination.vue'
import PriceHistoryChart from './PriceHistoryChart.vue'
import { priceHistoryService } from '@/services/priceHistoryService'
import { getErrorMessage } from '@/services/http'
import { formatThaiDate } from '@/utils/dates'
import { formatNumber } from '@/utils/format'

const open = ref(false)
const SERIES = [
  { id: 'shop', label: 'ราคาโรงงานที่ตั้ง', color: '#2563eb' },
  { id: 'rayong', label: 'ตลาดกลางระยอง', color: '#d97706' },
  { id: 'east', label: 'โรงงานตะวันออกที่คาด', color: '#16a34a' },
  { id: 'gate', label: 'ราคาที่ลานท้องถิ่นจ่ายได้ (DRC 100%)', color: '#7c3aed' },
  { id: 'wet', label: 'ราคาหน้าลานที่คาด (ยางสด · คนละหน่วย)', color: '#db2777' },
  { id: 'central', label: 'ราคากลาง กยท. (อ้างอิง)', color: '#94a3b8', dash: '5 4' },
]
const GROUPS = [{ v: 'week', t: 'รายสัปดาห์' }, { v: 'month', t: 'รายเดือน' }, { v: 'year', t: 'รายปี' }, { v: 'day', t: 'รายวัน' }, { v: 'quarter', t: 'ไตรมาส' }, { v: 'season', t: 'ฤดู' }]
const group = ref('week')
const visible = reactive({ shop: true, rayong: true, east: true, gate: true, wet: false, central: true })
const SEASON = { SUMMER: 'ร้อน', RAINY: 'ฝน', WINTER: 'หนาว' }

const ins = ref(null), insErr = ref('')
const bk = ref(null), bkLoading = ref(false), bkErr = ref('')
const daily = ref(null), dayPage = ref(1), dayLoading = ref(false), dayErr = ref('')
const tbPage = ref(1)

async function loadInsights() { insErr.value = ''; try { ins.value = await priceHistoryService.insights() } catch (e) { insErr.value = getErrorMessage(e, 'โหลดประวัติราคาไม่สำเร็จ (ฐานข้อมูลต้องเป็น v1.22.0)') } }
async function loadBuckets() { bkLoading.value = true; bkErr.value = ''; try { bk.value = await priceHistoryService.buckets(group.value); tbPage.value = 1 } catch (e) { bkErr.value = getErrorMessage(e, 'โหลดกราฟไม่สำเร็จ') } finally { bkLoading.value = false } }
async function loadDaily() { dayLoading.value = true; dayErr.value = ''; try { daily.value = await priceHistoryService.daily(dayPage.value, 10) } catch (e) { dayErr.value = getErrorMessage(e, 'โหลดบันทึกรายวันไม่สำเร็จ') } finally { dayLoading.value = false } }
onMounted(loadInsights)
watch(open, (v) => { if (v) { if (!bk.value) loadBuckets(); if (!daily.value) loadDaily(); loadInsights() } })
watch(group, loadBuckets)
watch(dayPage, loadDaily)
const reload = () => { loadInsights(); loadBuckets(); loadDaily() }

const n = (v) => (v == null ? '–' : formatNumber(v))
const signed = (v) => (v == null ? '–' : `${v > 0 ? '+' : ''}${formatNumber(v)}`)
const clock = (min) => (min == null ? '–' : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`)
const stamp = (iso) => (iso ? new Date(iso).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }) : '')
const dirIcon = (d) => (d === 'up' ? '▲' : d === 'down' ? '▼' : d === 'flat' ? '＝' : '')
const dirCls = (d) => (d === 'up' ? 'up' : d === 'down' ? 'dn' : '')

const summary = computed(() => {
  const t = ins.value?.trend
  if (!t) return ''
  return SERIES.slice(0, 4).map((s) => `${s.label.replace('ราคา', '').replace(/ \(.*\)/, '')} ${t[s.id]?.latest ? n(t[s.id].latest.price) : '–'}`).join(' · ')
})
const bucketLabel = (b) => {
  const g = group.value
  if (g === 'day') return formatThaiDate(b.key)
  if (g === 'week') return `${formatThaiDate(b.start)} – ${formatThaiDate(b.end)}`
  if (g === 'month') return formatThaiDate(`${b.key}-01`).replace(/^\d+ /, '')
  if (g === 'year') return `ปี ${Number(b.key) + 543}`
  if (g === 'quarter') return `ไตรมาส ${b.key.slice(6)}/${b.key.slice(0, 4)}`
  return `${b.seasonLabel} ${b.key.slice(0, 4)}${b.season === 'WINTER' ? `/${Number(b.key.slice(0, 4)) + 1}` : ''}`
}
const rowsAll = computed(() => [...(bk.value?.buckets ?? [])].reverse())
const rowsPage = computed(() => rowsAll.value.slice((tbPage.value - 1) * 10, tbPage.value * 10))
const tbPages = computed(() => Math.max(1, Math.ceil(rowsAll.value.length / 10)))
const cell = (st) => (st ? `${n(st.avg)}` : '–')
const cellRange = (st) => (st && st.n > 1 ? `${n(st.min)}–${n(st.max)}` : '')
const TIMING = [
  { id: 'rayong', pick: 'firstSeen', title: 'ตลาดกลางระยอง', what: 'ราคาปรากฏ (ระบบเห็นครั้งแรก)' },
  { id: 'east', pick: 'lastChange', title: 'โรงงานตะวันออกที่คาด', what: 'ราคาคาดการณ์นิ่งแล้ว (เปลี่ยนครั้งสุดท้ายของวัน)' },
  { id: 'shop', pick: 'lastChange', title: 'ราคาโรงงานที่ตั้ง', what: 'ตั้งราคา (ครั้งสุดท้ายของวัน)' },
]
const histMax = (h) => Math.max(1, ...h)
</script>

<template>
  <section class="card phi" aria-label="ประวัติราคายาง">
    <header class="phi__head">
      <button type="button" class="phi__toggle" :aria-expanded="open" @click="open = !open">
        <AppIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="16" />
        <span class="phi__title">ประวัติราคายาง <small>ราคาที่ระบบเก็บไว้เอง · เทียบสัปดาห์/เดือน/ปี · ไตรมาส · ฤดู</small></span>
        <span v-if="!open && summary" class="phi__sum">{{ summary }} <small>บาท/กก. ล่าสุด</small></span>
        <span v-else-if="!open && insErr" class="phi__sum phi__sum--mute">โหลดไม่สำเร็จ — คลิกเพื่อดู</span>
      </button>
      <button v-if="open" type="button" class="phi__btn" @click="reload"><AppIcon name="sync" :size="14" /> โหลดใหม่</button>
    </header>

    <div v-if="open" class="phi__body">
      <p v-if="insErr" class="phi__err">{{ insErr }}</p>

      <!-- ก) กราฟ -->
      <div class="blk">
        <div class="tabs" role="tablist"><button v-for="g in GROUPS" :key="g.v" type="button" role="tab" :aria-selected="group === g.v" :class="{ on: group === g.v }" @click="group = g.v">{{ g.t }}</button></div>
        <div class="legend"><label v-for="s in SERIES" :key="s.id"><input v-model="visible[s.id]" type="checkbox" /><i :style="{ background: s.color }" />{{ s.label }}</label></div>
        <p v-if="bkErr" class="phi__err">{{ bkErr }}</p>
        <p v-else-if="bkLoading && !bk" class="phi__muted">กำลังโหลด…</p>
        <p v-else-if="bk && !bk.buckets.length" class="phi__muted">ยังไม่มีข้อมูลในช่วงนี้ — ระบบเริ่มเก็บเมื่อคุณตั้งราคาโรงงานที่หน้ารับออเดอร์ใหม่ และเมื่อเปิดหน้านี้/ดึงราคา (เก็บอัตโนมัติทุก 30 นาทีขณะเปิดเซิร์ฟเวอร์)</p>
        <PriceHistoryChart v-else-if="bk" :buckets="bk.buckets" :series="SERIES" :visible="visible" :group="group" />
        <p class="phi__muted">กราฟแสดงค่าเฉลี่ยของแต่ละช่วง (บาท/กก. ก้อนถ้วย DRC 100% · “ราคาหน้าลานที่คาด” เป็นราคายางสด ตัวเลขต่ำกว่ามาก จึงปิดไว้ก่อน เปิดดูแยกได้) · พื้นหลัง: เหลือง = ฤดูร้อน (16 ก.พ.–15 พ.ค.) · ฟ้าเข้ม = ฤดูฝน (16 พ.ค.–15 ต.ค.) · ฟ้าอ่อน = ฤดูหนาว (16 ต.ค.–15 ก.พ.) · วางเมาส์/แตะเพื่อดูค่า</p>
      </div>

      <!-- ข) ตารางสรุปตามช่วง -->
      <div v-if="bk && rowsAll.length" class="blk">
        <h3>สรุปตามช่วง <small>{{ GROUPS.find((g) => g.v === group)?.t }} · ค่าเฉลี่ย (ต่ำสุด–สูงสุด) · เปลี่ยนจากช่วงก่อน</small></h3>
        <div class="scroll-x">
          <table class="tb">
            <thead><tr><th>ช่วง</th><th>ไตรมาส</th><th>ฤดู</th><th v-for="s in SERIES" :key="s.id" class="r">{{ s.label }}</th></tr></thead>
            <tbody>
              <tr v-for="b in rowsPage" :key="b.key">
                <td><b>{{ bucketLabel(b) }}</b></td><td>{{ b.quarter }}</td><td>{{ b.seasonLabel }}</td>
                <td v-for="s in SERIES" :key="s.id" class="r">{{ cell(b.stats[s.id]) }}<small>{{ cellRange(b.stats[s.id]) }}</small><small v-if="b.delta[s.id] != null" :class="b.delta[s.id] > 0 ? 'up' : b.delta[s.id] < 0 ? 'dn' : ''">{{ signed(b.delta[s.id]) }}</small></td>
              </tr>
            </tbody>
          </table>
        </div>
        <Pagination v-if="tbPages > 1" :page="tbPage" :total-pages="tbPages" :total="rowsAll.length" :page-size="10" @update:page="tbPage = $event" />
      </div>

      <!-- ค) แนวโน้ม -->
      <div v-if="ins" class="blk blk--ins">
        <h3><AppIcon name="chart" :size="14" /> แนวโน้ม และความผันผวน</h3>
        <ul class="trend">
          <li v-for="s in SERIES" :key="s.id">
            <span class="dot" :style="{ background: s.color }" /><b>{{ s.label }}</b>
            <template v-if="ins.trend[s.id].latest">
              ล่าสุด {{ n(ins.trend[s.id].latest.price) }} ({{ formatThaiDate(ins.trend[s.id].latest.date) }})
              <template v-if="ins.trend[s.id].week.delta != null"> · 7 วันล่าสุดเฉลี่ย {{ n(ins.trend[s.id].week.avg) }} <i :class="dirCls(ins.trend[s.id].direction)">{{ dirIcon(ins.trend[s.id].direction) }} {{ signed(ins.trend[s.id].week.delta) }}</i> จาก 7 วันก่อน</template>
              <template v-if="ins.trend[s.id].month.delta != null"> · 30 วัน {{ signed(ins.trend[s.id].month.delta) }}</template>
              <template v-if="ins.trend[s.id].volatility30 != null"> · ผันผวน ±{{ n(ins.trend[s.id].volatility30) }} ต่อครั้ง</template>
              <template v-if="ins.trend[s.id].range30"> · ช่วง 30 วัน {{ n(ins.trend[s.id].range30.min) }}–{{ n(ins.trend[s.id].range30.max) }}</template>
            </template>
            <template v-else><span class="phi__muted"> ยังไม่มีข้อมูล</span></template>
          </li>
        </ul>
      </div>

      <!-- ง) ราคาปรากฏกี่โมง -->
      <div v-if="ins" class="blk blk--ins">
        <h3><AppIcon name="clock" :size="14" /> ราคาปรากฏช่วงกี่โมง <small>เวลาที่ระบบ "เห็น" ราคา ไม่ใช่เวลาที่ตลาดประกาศ — ระบบดึงห่างกันราว 1 ชม. จึงคลาดเคลื่อนได้ประมาณนั้น</small></h3>
        <div class="tm">
          <div v-for="t in TIMING" :key="t.id" class="tm__c">
            <b>{{ t.title }}</b><small>{{ t.what }}</small>
            <template v-if="ins.timing[t.id][t.pick].n >= 3">
              <span class="tm__big">ช่วง {{ clock(ins.timing[t.id][t.pick].p25) }}–{{ clock(ins.timing[t.id][t.pick].p75) }} <em>ส่วนใหญ่</em></span>
              <small>กลาง ๆ {{ clock(ins.timing[t.id][t.pick].median) }} · เร็วสุด {{ clock(ins.timing[t.id][t.pick].earliest) }} · ช้าสุด {{ clock(ins.timing[t.id][t.pick].latest) }} · จาก {{ ins.timing[t.id][t.pick].n }} วัน<template v-if="ins.timing[t.id][t.pick].lateN"> (ไม่นับ {{ ins.timing[t.id][t.pick].lateN }} วันที่เห็นช้ากว่าวันของราคา)</template></small>
              <div class="hist" aria-hidden="true"><i v-for="(c, h) in ins.timing[t.id][t.pick].hist" :key="h" :style="{ height: `${(c / histMax(ins.timing[t.id][t.pick].hist)) * 100}%` }" :title="`${h}:00 · ${c} วัน`" /></div>
              <div class="hist__ax"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>
            </template>
            <small v-else class="phi__muted">ยังมีข้อมูลน้อย ({{ ins.timing[t.id][t.pick].n }} วัน — ต้องการอย่างน้อย 3 วัน)</small>
          </div>
        </div>
      </div>

      <!-- จ) โรงงานน่าจะอ้างอิงราคาไหน -->
      <div v-if="ins" class="blk blk--ins">
        <h3><AppIcon name="store" :size="14" /> โรงงานน่าจะอ้างอิงราคาไหน <small>เทียบ "ราคาโรงงานที่ตั้ง" กับราคาอ้างอิงแต่ละตัว — ส่วนต่างที่นิ่งที่สุด = ตามราคานั้นใกล้ที่สุด</small></h3>
        <p v-if="ins.reference.verdict === 'insufficient'" class="phi__muted">ข้อมูลยังไม่พอ — มีราคาที่ตั้ง {{ ins.reference.n }} วัน แต่ต้องมีวันที่เทียบกับราคาอ้างอิงได้ ≥ {{ ins.reference.minPairs }} วันต่อตัว (ตั้งราคาโรงงานที่หน้ารับออเดอร์ใหม่ทุกวันทำการ)</p>
        <template v-else>
          <p class="best">ตามได้ใกล้ที่สุด: <b>{{ ins.reference.best.label }}</b> · ราคาที่ตั้ง ≈ ราคานั้น {{ signed(ins.reference.best.meanOffset) }} (แกว่ง ±{{ n(ins.reference.best.sdOffset) }}) · ขยับทิศทางเดียวกัน {{ ins.reference.best.agreePct ?? '–' }}% ของวันที่ราคาเปลี่ยน</p>
          <p v-if="ins.reference.prediction" class="best best--p">วันนี้ถ้าโรงงานตามตัวนี้ → ราคาโรงงานน่าจะอยู่ราว <b>{{ n(ins.reference.prediction.price) }}</b> <small>({{ n(ins.reference.prediction.low) }}–{{ n(ins.reference.prediction.high) }})</small></p>
          <p v-else class="phi__muted">วันนี้ยังไม่มีราคาอ้างอิงตัวนั้นออก จึงยังคาดราคาไม่ได้</p>
        </template>
        <div v-if="ins.reference.n" class="scroll-x">
          <table class="tb">
            <thead><tr><th>ราคาอ้างอิง</th><th class="r">วันที่เทียบได้</th><th class="r">ส่วนต่างเฉลี่ย</th><th class="r">แกว่ง (±)</th><th class="r">ขยับตามกัน</th></tr></thead>
            <tbody><tr v-for="c in ins.reference.candidates" :key="c.id" :class="{ best: ins.reference.best?.id === c.id }"><td>{{ c.label }}</td><td class="r">{{ c.n }}</td><td class="r">{{ signed(c.meanOffset) }}</td><td class="r">{{ n(c.sdOffset) }}</td><td class="r">{{ c.agreePct == null ? '–' : `${c.agreePct}%` }}<small v-if="c.moves">{{ c.agree }}/{{ c.moves }} ครั้ง</small></td></tr></tbody>
          </table>
        </div>
        <p class="phi__muted">หมายเหตุ: นี่คือความสัมพันธ์จากข้อมูลที่เก็บเอง ไม่ได้ยืนยันว่าโรงงานใช้ราคาไหนจริง ยิ่งเก็บนานยิ่งเชื่อถือได้</p>
      </div>

      <!-- ฉ) บันทึกรายวัน -->
      <div class="blk">
        <h3>บันทึกรายวัน <small>ราคาของแต่ละวัน · ดึงหลายรอบในวันเดียวกันจะเก็บค่าล่าสุดเสมอ · แสดงเวลาที่ดึงล่าสุดและวันที่ดึง</small></h3>
        <p v-if="dayErr" class="phi__err">{{ dayErr }}</p>
        <div class="scroll-x">
          <table class="tb" :class="{ dim: dayLoading }">
            <thead><tr><th>ราคาของวันที่</th><th>ไตรมาส</th><th>ฤดู</th><th class="r">ราคาโรงงานที่ตั้ง</th><th class="r">ตลาดกลางระยอง</th><th class="r">โรงงานตะวันออกที่คาด</th><th class="r">ลานท้องถิ่นจ่ายได้ (DRC 100%)</th><th class="r">ราคาหน้าลานที่คาด (ยางสด)</th><th class="r">ราคากลาง กยท.</th></tr></thead>
            <tbody>
              <tr v-for="r in daily?.rows ?? []" :key="r.date">
                <td><b>{{ formatThaiDate(r.date) }}</b></td><td>{{ r.quarter }}</td><td>{{ SEASON[r.season] ? `ฤดู${SEASON[r.season]}` : '' }}</td>
                <td v-for="k in ['shop', 'rayong', 'east']" :key="k" class="r">
                  <template v-if="r[k]">{{ n(r[k].price) }}<small>ดึงล่าสุด {{ r[k].pulledOn === r.date ? '' : `${formatThaiDate(r[k].pulledOn)} ` }}{{ stamp(r[k].pulledAt) }} · {{ r[k].pulls }} ครั้ง<template v-if="r[k].backfilled"> · เติมย้อนหลัง</template></small></template>
                  <template v-else>–</template>
                </td>
                <td class="r">
                  <template v-if="r.gate">{{ n(r.gate.price) }}<small v-if="r.gate.low != null">ช่วง {{ n(r.gate.low) }}–{{ n(r.gate.high) }}</small><small>ดึงล่าสุด {{ r.gate.pulledOn === r.date ? '' : `${formatThaiDate(r.gate.pulledOn)} ` }}{{ stamp(r.gate.pulledAt) }} · {{ r.gate.pulls }} ครั้ง</small></template><template v-else>–</template>
                </td>
                <td class="r">
                  <template v-if="r.wet">{{ n(r.wet.price) }}<small v-if="r.wet.drcPct != null">ที่ DRC {{ n(r.wet.drcPct) }}%</small><small>ดึงล่าสุด {{ r.wet.pulledOn === r.date ? '' : `${formatThaiDate(r.wet.pulledOn)} ` }}{{ stamp(r.wet.pulledAt) }} · {{ r.wet.pulls }} ครั้ง</small></template><template v-else>–</template>
                </td>
                <td class="r">{{ n(r.central) }}</td>
              </tr>
              <tr v-if="daily && !daily.rows.length"><td colspan="9" class="phi__muted">ยังไม่มีบันทึก</td></tr>
            </tbody>
          </table>
        </div>
        <Pagination v-if="daily && daily.totalPages > 1" :page="daily.page" :total-pages="daily.totalPages" :total="daily.total" :page-size="10" :disabled="dayLoading" @update:page="dayPage = $event" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.phi { display: flex; flex-direction: column; gap: 12px; padding: 12px 18px; }
.phi__head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.phi__toggle { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; text-align: left; flex-wrap: wrap; } .phi__toggle:hover .phi__title { color: var(--blue-700); }
.phi__title { font-size: 16px; font-weight: 800; color: var(--slate-900); } .phi__title small { font-weight: 500; color: var(--slate-500); margin-left: 8px; font-size: 12px; }
.phi__sum { font-size: 13px; color: var(--slate-700); font-variant-numeric: tabular-nums; } .phi__sum small { color: var(--slate-500); font-size: 11px; } .phi__sum--mute { color: var(--slate-400); }
.phi__btn { display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; border-radius: 9px; background: var(--blue-50); color: var(--blue-700); border: 1px solid var(--blue-100); font-size: 12px; font-weight: 700; }
.phi__body { display: flex; flex-direction: column; gap: 12px; }
.phi__muted { font-size: 11.5px; color: var(--slate-500); line-height: 1.6; } .phi__err { color: #dc2626; font-size: 12px; }
.blk { padding: 12px 14px; border-radius: 14px; background: var(--slate-50); border: 1px solid var(--slate-100); display: flex; flex-direction: column; gap: 10px; }
.blk--ins { background: #f8fafc; }
.blk h3 { font-size: 13px; font-weight: 800; color: var(--slate-800); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; } .blk h3 small { font-weight: 500; color: var(--slate-500); font-size: 11.5px; }
.tabs { display: flex; gap: 6px; flex-wrap: wrap; } .tabs button { padding: 5px 14px; border-radius: 9999px; background: #fff; border: 1px solid var(--slate-200); font-size: 12.5px; font-weight: 600; color: var(--slate-600); } .tabs button.on { background: var(--blue-600); border-color: var(--blue-600); color: #fff; }
.legend { display: flex; gap: 6px 16px; flex-wrap: wrap; font-size: 12px; color: var(--slate-700); } .legend label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; } .legend i { width: 14px; height: 4px; border-radius: 2px; }
.scroll-x { overflow-x: auto; } .tb { width: 100%; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; } .tb.dim { opacity: .55; }
.tb th { text-align: left; font-size: 11px; font-weight: 700; color: var(--slate-500); padding: 5px 10px; border-bottom: 1px solid var(--slate-200); white-space: nowrap; } .tb td { padding: 6px 10px; background: #fff; border-bottom: 1px solid var(--slate-100); vertical-align: top; }
.tb td small { display: block; font-size: 10px; color: var(--slate-500); } .tb td small.up, i.up { color: #15803d; } .tb td small.dn, i.dn { color: #dc2626; } .r { text-align: right !important; } .tb tr.best td { background: #f0fdf4; font-weight: 700; }
.trend { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: var(--slate-700); line-height: 1.6; } .trend i { font-style: normal; font-weight: 700; } .dot { display: inline-block; width: 9px; height: 9px; border-radius: 3px; margin-right: 6px; } .trend b { margin-right: 6px; }
.tm { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; } .tm__c { background: #fff; border: 1px solid var(--slate-100); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; } .tm__c small { font-size: 10.5px; color: var(--slate-500); line-height: 1.5; }
.tm__big { font-size: 20px; font-weight: 800; color: var(--slate-900); font-variant-numeric: tabular-nums; } .tm__big em { font-style: normal; font-size: 11px; color: var(--slate-500); font-weight: 500; }
.hist { display: flex; align-items: flex-end; gap: 2px; height: 36px; } .hist i { flex: 1; background: var(--blue-300, #93c5fd); border-radius: 2px 2px 0 0; min-height: 1px; } .hist__ax { display: flex; justify-content: space-between; font-size: 9.5px; color: var(--slate-400); }
.best { font-size: 12.5px; color: var(--slate-700); line-height: 1.7; } .best b { color: #14532d; } .best--p { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 6px 10px; }
</style>
