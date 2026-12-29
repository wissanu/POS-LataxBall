<script setup>
// แถวลูกค้า 1 ราย: ย่อ/ขยายได้
//   ย่อ  : ชื่อ · DRC% เฉลี่ย · ปุ่มไอคอนเล็ก "ประเมินราคา"
//   ขยาย : DRC% และราคารับซื้อรายรอบที่ขายโรงงาน (พร้อมวันที่ซื้อ) + ค่าเฉลี่ย · comment ตอนรับซื้อ · ช่อง note เฝ้าระวังลูกค้า · ปุ่ม "ประเมินราคา" ปกติ
import { computed, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import CustomerProfile from './CustomerProfile.vue'
import { customerStatsService } from '@/services/customerStatsService'
import { getErrorMessage } from '@/services/http'
import { useToast } from '@/composables/useToast'
import { useTodayFactoryPrice } from '@/composables/useTodayFactoryPrice'
import { MIN_PROFIT_PER_KG } from '@/stores/profitFilter'
import { formatThaiDate } from '@/utils/dates'
import { formatKg, formatMoney, formatNumber, firstLetter, round2, sanitizeDecimal, toNumber } from '@/utils/format'

const props = defineProps({ c: { type: Object, required: true }, tone: { type: String, default: 'idle' }, typeLabel: { type: String, default: '' }, confLabel: { type: String, default: '' }, noConf: { type: String, default: '' }, periods: { type: Object, default: null }, shopPeriods: { type: Object, default: null }, shopLoss: { type: Object, default: null } })
const emit = defineEmits(['estimate', 'changed'])
const toast = useToast()

const open = ref(false)
const loading = ref(false)
const error = ref('')
const detail = ref(null)
const note = ref(props.c.note ?? '')
const saving = ref(false)
const noteDirty = computed(() => (note.value ?? '').trim() !== (props.c.note ?? '').trim())

async function load() {
  loading.value = true; error.value = ''
  try { detail.value = await customerStatsService.detail(props.c.key) } catch (e) { error.value = getErrorMessage(e, 'โหลดรายละเอียดไม่สำเร็จ') } finally { loading.value = false }
}
function toggle() { open.value = !open.value; if (open.value && !detail.value) load() }
async function saveNote() {
  saving.value = true
  try {
    await customerStatsService.setNote(props.c.key, note.value ?? '')
    toast.success(note.value.trim() ? 'บันทึก note แล้ว' : 'ล้าง note แล้ว')
    emit('changed')
  } catch (e) { toast.error(getErrorMessage(e, 'บันทึก note ไม่สำเร็จ')) } finally { saving.value = false }
}
// ---- เกณฑ์รับซื้อรายคน: ราคารับซื้อสูงสุดที่ยอมรับ → กำหนดสีเขียว/แดงของเกรดที่หน้ารับออเดอร์ใหม่ ----
const todayPrice = useTodayFactoryPrice()
const cap = ref(props.c.maxBuyPrice == null ? '' : String(props.c.maxBuyPrice))
watch(() => props.c.maxBuyPrice, (v) => { cap.value = v == null ? '' : String(v) })
const capDirty = computed(() => (cap.value === '' ? null : toNumber(cap.value)) !== (props.c.maxBuyPrice ?? null))
const savingCap = ref(false)
const defaultMax = computed(() => (todayPrice.value != null && props.c.drcPct != null ? round2((todayPrice.value * props.c.drcPct) / 100 - MIN_PROFIT_PER_KG) : null))
const onCap = (e) => { cap.value = sanitizeDecimal(e.target.value, 2); e.target.value = cap.value }
async function saveCap(clear = false) {
  const v = clear || cap.value === '' ? null : toNumber(cap.value)
  if (v != null && !(v >= 1 && v <= 500)) return toast.error('ราคารับซื้อสูงสุดต้องอยู่ระหว่าง 1 - 500 บาท/กก.')
  savingCap.value = true
  try {
    await customerStatsService.setCap(props.c.key, v)
    toast.success(v == null ? 'ล้างเกณฑ์แล้ว — กลับไปใช้เกณฑ์กำไรขั้นต่ำปกติ' : `ตั้งเกณฑ์ราคารับซื้อสูงสุด ${formatNumber(v)} บาท/กก. แล้ว`)
    emit('changed')
  } catch (e) { toast.error(getErrorMessage(e, 'บันทึกเกณฑ์ไม่สำเร็จ')) } finally { savingCap.value = false }
}
const rounds = computed(() => detail.value?.rounds ?? [])
// ---- DRC% ถัวน้ำหนักรายไตรมาส / ฤดู (ปีนี้ + ปีก่อน) ----
const pTab = ref('season')
const pRows = computed(() => [...((pTab.value === 'season' ? props.periods?.seasons : props.periods?.quarters) ?? [])].reverse())
const shopRow = (k) => ((pTab.value === 'season' ? props.shopPeriods?.seasons : props.shopPeriods?.quarters) ?? []).find((x) => x.key === k)
const pSignedTxt = (v) => (v == null ? '–' : `${v > 0 ? '▲' : v < 0 ? '▼' : '＝'} ${formatNumber(Math.abs(v))}`)
const pCls = (v) => (v == null || v === 0 ? '' : v > 0 ? 'up' : 'dn')
const spark = computed(() => {
  const a = [...(pTab.value === 'season' ? props.periods?.seasons : props.periods?.quarters) ?? []]
  if (a.length < 2) return null
  const v = a.map((x) => x.drcPct), lo = Math.min(...v), hi = Math.max(...v), span = Math.max(hi - lo, 1)
  return a.map((x, i) => `${(i / (a.length - 1)) * 118 + 1},${26 - ((x.drcPct - lo) / span) * 22 - 2}`).join(' ')
})
const curSeason = computed(() => props.periods?.seasons?.find((x) => x.current) ?? null)
const avgDrc = computed(() => (props.c.drcPct == null ? null : props.c.drcPct))
// ---- อัตราสูญเสียน้ำ (น้ำหนักหายจากตอนรับซื้อถึงโรงงานชั่ง) ----
const water = computed(() => props.c.waterLoss ?? null)
const waterRounds = computed(() => detail.value?.waterRounds ?? [])
const vsShop = computed(() => (water.value && props.shopLoss ? round2(water.value.lossPct - props.shopLoss.lossPct) : null))
const lossCls = (v) => (v == null || !props.shopLoss ? '' : v > props.shopLoss.lossPct ? 'dn' : v < props.shopLoss.lossPct ? 'up' : '')
const heldTxt = (h) => (h == null ? '–' : h < 48 ? `${formatNumber(Math.round(h * 10) / 10)} ชม.` : `${formatNumber(Math.round(h / 2.4) / 10)} วัน`)
const dates = (r) => r.buyDates.map((d) => formatThaiDate(d)).join(', ')
const trendTxt = (t) => (t == null ? '' : `${t > 0 ? '▲' : t < 0 ? '▼' : '='} ${formatNumber(Math.abs(t))} จุด`)
</script>

<template>
  <div class="cc" :class="[`cc--${tone}`, { 'cc--open': open }]">
    <div class="cc__head" role="button" tabindex="0" :aria-expanded="open" :aria-label="`${c.name} — ${open ? 'ย่อ' : 'ขยาย'}`" @click="toggle" @keydown.enter.prevent="toggle" @keydown.space.prevent="toggle">
      <AppIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="16" class="cc__chev" />
      <span class="av">{{ firstLetter(c.name) }}</span>
      <span class="who">
        <b>{{ c.name }} <span v-if="c.note" class="cc__flag" title="มี note เฝ้าระวัง"><AppIcon name="message" :size="12" /> note</span><span v-if="c.maxBuyPrice != null" class="cc__flag cc__flag--cap" title="เกณฑ์ราคารับซื้อสูงสุดที่ตั้งไว้">เกณฑ์ ≤ {{ formatNumber(c.maxBuyPrice) }}</span></b>
        <small>{{ typeLabel }} · ขายให้ร้าน {{ c.orders }} ใบ · {{ formatKg(c.boughtKg) }} · ล่าสุด {{ c.lastBuyDate }}</small>
      </span>
      <span class="drc">
        <template v-if="c.drcPct != null">
          <b>{{ formatNumber(c.drcPct) }}%</b>
          <small>{{ confLabel }} · {{ c.lots }} ล็อต<template v-if="c.trendPct != null"> · <i :class="c.trendPct < 0 ? 'dn' : 'up'">{{ trendTxt(c.trendPct) }}</i></template></small>
        </template>
        <template v-else><b class="na">–</b><small>{{ noConf }}</small></template>
      </span>
      <span class="drc loss">
        <template v-if="water">
          <b>{{ formatNumber(water.lossPct) }}%</b>
          <small>น้ำหาย · {{ water.rounds }} รอบ</small>
        </template>
        <template v-else><b class="na">–</b><small>น้ำหาย</small></template>
      </span>
      <!-- ย่อ: ปุ่มไอคอนเล็ก เรียกหน้า "ประเมินราคา" เดิม -->
      <button v-if="!open" type="button" class="cc__icon" title="ประเมินราคา" aria-label="ประเมินราคา" @click.stop="emit('estimate', c)"><AppIcon name="cash" :size="16" /></button>
      <!-- ป้ายลักษณะยางอยู่แถวล่างเต็มความกว้าง การ์ดจึงเตี้ยและสูงเท่า ๆ กัน -->
      <CustomerProfile v-if="!open" class="cc__tags" :customer="c" compact />
    </div>

    <div v-if="open" class="cc__body">
      <CustomerProfile :customer="c" />

      <div class="cc__sum">
        <span>DRC% เฉลี่ย <b>{{ avgDrc == null ? '–' : `${formatNumber(avgDrc)}%` }}</b></span>
        <span>ราคารับซื้อเฉลี่ย <b>{{ detail?.avgBuyPrice == null ? '–' : `${formatNumber(detail.avgBuyPrice)} บาท/กก.` }}</b></span>
        <span>เฉลี่ยตรง ๆ (เทียบ) <b>{{ c.simplePct == null ? '–' : `${formatNumber(c.simplePct)}%` }}</b></span>
      </div>

      <div class="cc__per">
        <div class="cc__perh"><b>อัตราสูญเสียน้ำ (ตอนรับซื้อ → โรงงานชั่ง)</b></div>
        <template v-if="water">
          <div class="cc__sum">
            <span>เฉลี่ยถัวน้ำหนัก <b>{{ formatNumber(water.lossPct) }}%</b></span>
            <span v-if="shopLoss">ทั้งร้าน <b>{{ formatNumber(shopLoss.lossPct) }}%</b></span>
            <span v-if="vsShop != null">เทียบร้าน <b :class="lossCls(water.lossPct)">{{ vsShop > 0 ? '▲ หายมากกว่า' : vsShop < 0 ? '▼ หายน้อยกว่า' : 'เท่ากัน' }} {{ vsShop ? formatNumber(Math.abs(vsShop)) : '' }}</b></span>
            <span>น้ำหนักหายรวม <b>{{ formatKg(water.lossKg) }}</b> จาก {{ formatKg(water.kg) }}</span>
            <span>เวลาจากซื้อถึงโรงงาน <b>{{ heldTxt(water.avgHours) }}</b></span>
            <span>เที่ยวที่มียางคนนี้คนเดียว <b>{{ water.soloLossPct == null ? '–' : `${formatNumber(water.soloLossPct)}%` }}</b> ({{ water.soloRounds }} รอบ)</span>
          </div>
          <div v-if="waterRounds.length" class="scroll-x cc__scroll">
            <table class="cc__tb">
              <thead><tr><th>ขายโรงงาน</th><th>ซื้อยางวันที่</th><th class="r">น้ำหนัก</th><th class="r">สูญเสีย</th><th class="r">หาย (กก.)</th><th class="r">ซื้อ → โรงงาน</th><th>ที่มาของค่า</th></tr></thead>
              <tbody>
                <tr v-for="r in waterRounds" :key="r.lotId">
                  <td><b>{{ r.saleNo }}</b><small>{{ formatThaiDate(r.saleDate) }}</small></td>
                  <td>{{ dates(r) || '–' }}</td>
                  <td class="r">{{ formatKg(r.kg) }}</td>
                  <td class="r strong"><i :class="lossCls(r.lossPct)">{{ formatNumber(r.lossPct) }}%</i></td>
                  <td class="r">{{ formatKg(r.lossKg) }}</td>
                  <td class="r">{{ heldTxt(r.hours) }}</td>
                  <td>{{ r.solo ? 'ยางคนเดียวทั้งเที่ยว' : 'ค่าร่วมของเที่ยว' }}<small v-if="!r.solo">ส่วนของคนนี้ {{ formatNumber(r.sharePct) }}%</small></td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <p v-else class="cc__muted">ยังไม่มีรอบที่ส่งโรงงาน (ต้องเลือกใบรับซื้อต้นทางที่หน้า การขนส่ง)</p>
        <p class="cc__muted">สูญเสีย = (น้ำหนักยางจริงที่ซื้อ − น้ำหนักโรงงานชั่ง) ÷ น้ำหนักที่ซื้อ · โรงงานชั่งรวมทั้งเที่ยว เที่ยวที่ปนหลายคนจึงได้ค่าเดียวกันทุกคน ดูค่าจากเที่ยวคนเดียวประกอบ · รอบที่ค้างนานมักหายมากกว่า จึงควรดูเวลาประกอบ · นับเฉพาะเที่ยวยางก้อนถ้วยล้วน</p>
      </div>

      <div class="cc__per">
        <div class="cc__perh">
          <b>DRC% ถัวน้ำหนัก รายไตรมาส / ฤดู</b>
          <span class="cc__tabs"><button type="button" :class="{ on: pTab === 'season' }" @click="pTab = 'season'">ฤดู</button><button type="button" :class="{ on: pTab === 'quarter' }" @click="pTab = 'quarter'">ไตรมาส</button></span>
          <svg v-if="spark" width="120" height="28" class="cc__spark" aria-hidden="true"><polyline :points="spark" fill="none" stroke="#2563eb" stroke-width="2" stroke-linejoin="round" /></svg>
        </div>
        <div v-if="pRows.length" class="scroll-x">
          <table class="cc__tb">
            <thead><tr><th>ช่วง</th><th class="r">น้ำหนัก</th><th class="r">DRC% ถัวน้ำหนัก</th><th class="r">เทียบช่วงก่อน</th><th class="r">เทียบทั้งร้าน</th></tr></thead>
            <tbody>
              <tr v-for="p in pRows" :key="p.key" :class="{ cur: p.current }">
                <td><b>{{ p.label }}</b><small>{{ formatThaiDate(p.start) }} – {{ formatThaiDate(p.end) }}{{ p.current ? ' · ช่วงนี้' : '' }}</small></td>
                <td class="r">{{ formatKg(p.kg) }}<small>{{ p.lots }} ล็อต · ซื้อ {{ p.buyDays }} วัน</small></td>
                <td class="r strong">{{ formatNumber(p.drcPct) }}%<small>โรงงานวัดตรง {{ p.kg > 0 ? Math.round((p.measuredKg / p.kg) * 100) : 0 }}%</small></td>
                <td class="r"><i :class="pCls(p.deltaPrev)">{{ pSignedTxt(p.deltaPrev) }}</i></td>
                <td class="r"><i :class="pCls(p.vsShop)">{{ pSignedTxt(p.vsShop) }}</i><small v-if="shopRow(p.key)">ร้าน {{ formatNumber(shopRow(p.key).drcPct) }}%</small></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="cc__muted">ยังไม่มีข้อมูลรายช่วง (ต้องมียางที่ขายโรงงานพร้อม DRC% ในปีนี้หรือปีก่อน)</p>
        <p class="cc__muted">ถัวน้ำหนัก = Σ(น้ำหนัก × DRC%) ÷ Σน้ำหนัก นับตามวันที่ซื้อยาง · ฤดูร้อน 16 ก.พ.–15 พ.ค. · ฝน 16 พ.ค.–15 ต.ค. · หนาว 16 ต.ค.–15 ก.พ. · เก็บให้ดูเฉพาะปีนี้กับปีก่อน (ข้ามปีใหม่ ข้อมูลปีก่อนหน้านั้นจะไม่แสดง) · “เทียบทั้งร้าน” = เทียบลูกค้าที่มีชื่อทุกคนในช่วงเดียวกัน · DRC% เฉลี่ยรวมด้านบนคำนวณแบบเดิม</p>
      </div>

      <p v-if="loading" class="cc__muted">กำลังโหลดรายรอบ…</p>
      <p v-else-if="error" class="cc__err">{{ error }} <button type="button" class="lnk" @click="load">ลองใหม่</button></p>
      <template v-else-if="detail">
        <div v-if="rounds.length" class="scroll-x">
          <table class="cc__tb">
            <thead><tr><th>ขายโรงงาน</th><th>ซื้อยางวันที่</th><th class="r">น้ำหนัก</th><th class="r">ราคารับซื้อ</th><th class="r">DRC%</th><th>comment ตอนรับซื้อ</th></tr></thead>
            <tbody>
              <tr v-for="r in rounds" :key="r.lotId">
                <td><b>{{ r.saleNo }}</b><small>{{ formatThaiDate(r.saleDate) }}</small></td>
                <td>{{ dates(r) || '–' }}</td>
                <td class="r">{{ formatKg(r.kg) }}</td>
                <td class="r">{{ r.buyPrice == null ? '–' : formatNumber(r.buyPrice) }}</td>
                <td class="r strong">{{ formatNumber(r.drcPct) }}%<small>{{ r.measured ? 'โรงงานวัดตรง' : 'โมเดลแยกให้' }}</small></td>
                <td class="cm"><template v-if="r.comments.length"><p v-for="(x, i) in r.comments" :key="i"><small>{{ formatThaiDate(x.date) }}</small> {{ x.text }}</p></template><template v-else>–</template></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="cc__muted">ยังไม่มีรอบที่ขายโรงงานพร้อมยอดบิล</p>
        <div v-if="detail.pendingComments?.length" class="cc__pend">
          <b>comment ของใบที่ยังไม่ได้ส่งโรงงาน</b>
          <p v-for="(x, i) in detail.pendingComments" :key="i"><small>{{ formatThaiDate(x.date) }} · {{ x.no }}</small> {{ x.text }}</p>
        </div>
      </template>

      <div class="cc__cap">
        <label :for="`cap-${c.key}`">เกณฑ์รับซื้อรายคน <small>— ราคารับซื้อสูงสุดที่ยอมรับ (บาท/กก.) กำหนดสีเขียว/แดงของเกรดที่หน้ารับออเดอร์ใหม่</small></label>
        <div class="cc__caprow">
          <input :id="`cap-${c.key}`" :value="cap" inputmode="decimal" maxlength="6" autocomplete="off" placeholder="เช่น 37.50" @input="onCap" @keydown.enter.prevent="saveCap()" />
          <button type="button" class="cc__btn cc__btn--soft" :disabled="!capDirty || savingCap" @click="saveCap()">บันทึกเกณฑ์</button>
          <button v-if="c.maxBuyPrice != null" type="button" class="cc__btn cc__btn--soft" :disabled="savingCap" @click="saveCap(true)">ล้างเกณฑ์</button>
        </div>
        <p class="cc__capnote">
          <template v-if="defaultMax != null">เกณฑ์ปกติ (กำไร ≥ {{ formatNumber(MIN_PROFIT_PER_KG) }} บาท/กก.) ที่ราคาโรงงานวันนี้ {{ formatNumber(todayPrice) }} × DRC {{ formatNumber(c.drcPct) }}% → เขียวถึง <b>{{ formatNumber(defaultMax) }}</b> บาท/กก. · </template>
          เกรดที่ราคาเกินเกณฑ์ที่ตั้ง = สีแดง “เกณฑ์เฝ้าระวัง” · เกรดที่ผ่าน = สีเขียว “เกณฑ์ทดลอง” (ไม่ตั้งเกณฑ์ = ใช้เกณฑ์ปกติ)
        </p>
      </div>

      <label class="cc__note">
        <span>note เฝ้าระวังลูกค้า</span>
        <textarea v-model="note" rows="2" maxlength="1000" placeholder="เช่น ชอบผสมยางเปียก / ระวังเศษดินปน — ข้อความนี้แสดงที่บิลขายโรงงานรายลูกค้าด้วย" />
      </label>
      <div class="cc__act">
        <button type="button" class="cc__btn cc__btn--soft" :disabled="!noteDirty || saving" @click="saveNote">{{ saving ? 'กำลังบันทึก…' : 'บันทึก note' }}</button>
        <button type="button" class="cc__btn" @click="emit('estimate', c)"><AppIcon name="cash" :size="15" /> ประเมินราคา</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cc { background: #fff; border: 1px solid var(--slate-100); border-left-width: 4px; border-radius: var(--radius-lg, 14px); overflow: hidden; }
.cc--bad { border-left-color: #dc2626; } .cc--ok { border-left-color: #16a34a; } .cc--mid { border-left-color: #d97706; } .cc--idle { border-left-color: var(--slate-200); }
.cc--open { grid-column: 1 / -1; box-shadow: 0 2px 12px rgba(15, 23, 42, .07); }
.cc:not(.cc--open) { display: flex; flex-direction: column; } .cc:not(.cc--open) > .cc__head { flex: 1; }
.cc__head { display: flex; align-items: center; gap: 12px; padding: 12px 14px; cursor: pointer; } .cc__head:hover { background: var(--slate-50); }
.cc:not(.cc--open) > .cc__head { flex-wrap: wrap; align-content: center; row-gap: 6px; }
.cc:not(.cc--open) .who { flex: 1 1 140px; }
.cc__tags { flex-basis: 100%; padding-left: 28px; }
.cc__chev { color: var(--slate-400); flex: none; }
.av { flex: none; width: 38px; height: 38px; border-radius: 9999px; background: var(--blue-50); color: var(--blue-700); display: grid; place-items: center; font-weight: 800; }
.who { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.who b { font-size: 14px; color: var(--slate-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .who small, .drc small { font-size: 11px; color: var(--slate-500); }
.cc__flag { margin-left: 6px; display: inline-flex; align-items: center; gap: 3px; padding: 0 7px; border-radius: 9999px; background: var(--amber-50); color: #b45309; font-size: 10.5px; font-weight: 700; vertical-align: middle; }
.drc { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; text-align: right; }
.drc b { font-size: 20px; font-weight: 800; color: var(--slate-900); } .drc b.na { color: var(--slate-400, #94a3b8); }
.loss { min-width: 76px; }
.cc__sum b.up { color: #15803d; } .cc__sum b.dn { color: #dc2626; }
.cc__scroll { max-height: 320px; overflow: auto; }
.drc i { font-style: normal; font-weight: 700; } .drc i.up { color: var(--green-700); } .drc i.dn { color: var(--red-700); }
.cc__icon { flex: none; width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: var(--blue-50); color: var(--blue-700); border: 1px solid var(--blue-100); } .cc__icon:hover { background: var(--blue-100); }
.cc__body { padding: 4px 16px 14px 18px; display: flex; flex-direction: column; gap: 10px; border-top: 1px solid var(--slate-100); }
.cc__sum { display: flex; flex-wrap: wrap; gap: 6px 22px; font-size: 12px; color: var(--slate-500); } .cc__sum b { color: var(--slate-900); font-size: 14px; margin-left: 4px; font-variant-numeric: tabular-nums; }
.cc__muted { font-size: 12px; color: var(--slate-400); } .cc__err { font-size: 12px; color: #dc2626; } .lnk { color: var(--blue-700); font-weight: 600; margin-left: 6px; }
.scroll-x { overflow-x: auto; }
.cc__tb { width: 100%; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.cc__tb th { text-align: left; font-size: 11px; font-weight: 700; color: var(--slate-500); padding: 5px 10px; border-bottom: 1px solid var(--slate-200); white-space: nowrap; } .cc__tb td { padding: 7px 10px; border-bottom: 1px solid var(--slate-100); vertical-align: top; }
.cc__tb td small { display: block; font-size: 10.5px; color: var(--slate-500); } .r { text-align: right !important; } .strong { font-weight: 800; color: var(--slate-900); }
.cc__tb .cm { min-width: 180px; max-width: 320px; } .cc__tb .cm p { margin: 0 0 3px; line-height: 1.5; white-space: pre-wrap; } .cc__tb .cm small { display: inline; margin-right: 4px; }
.cc__pend { padding: 8px 12px; border-radius: 10px; background: var(--amber-50); border: 1px solid #fcd34d; font-size: 12px; color: #92400e; line-height: 1.6; } .cc__pend p { margin: 2px 0 0; white-space: pre-wrap; }
.cc__per { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border-radius: 10px; background: var(--slate-50); border: 1px solid var(--slate-100); }
.cc__perh { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 12.5px; color: var(--slate-800); } .cc__spark { margin-left: auto; }
.cc__tabs { display: inline-flex; gap: 4px; } .cc__tabs button { padding: 2px 12px; border-radius: 9999px; border: 1px solid var(--slate-200); background: #fff; font-size: 11.5px; font-weight: 600; color: var(--slate-600); } .cc__tabs button.on { background: var(--blue-600); border-color: var(--blue-600); color: #fff; }
.cc__tb tr.cur td { background: #f0fdf4; } .cc__tb i { font-style: normal; font-weight: 700; } .cc__tb i.up { color: #15803d; } .cc__tb i.dn { color: #dc2626; }
.cc__flag--cap { background: #fef2f2; color: #b91c1c; }
.cc__cap { display: flex; flex-direction: column; gap: 4px; } .cc__cap > label { font-size: 12px; font-weight: 700; color: var(--slate-700); } .cc__cap small { font-weight: 500; color: var(--slate-500); }
.cc__caprow { display: flex; gap: 8px; flex-wrap: wrap; } .cc__caprow input { width: 140px; height: 36px; padding: 0 10px; border: 1px solid var(--slate-200); border-radius: 10px; font: inherit; font-size: 14px; font-variant-numeric: tabular-nums; }
.cc__capnote { font-size: 11px; color: var(--slate-500); line-height: 1.5; } .cc__capnote b { color: var(--slate-900); }
.cc__note { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 700; color: var(--slate-700); }
.cc__note textarea { width: 100%; padding: 8px 10px; border: 1px solid var(--slate-200); border-radius: 10px; font: inherit; font-size: 13px; font-weight: 400; resize: vertical; }
.cc__act { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.cc__btn { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 10px; background: var(--blue-600); color: #fff; font-size: 13px; font-weight: 700; } .cc__btn:hover { filter: brightness(.95); }
.cc__btn--soft { background: var(--slate-100); color: var(--slate-700); } .cc__btn:disabled { opacity: .45; cursor: not-allowed; }
/* การ์ดแคบ (แท็บเล็ตแนวนอน 2 คอลัมน์): ชื่อ + ปุ่ม อยู่แถวบน · ตัวเลขอยู่แถวถัดไป ไม่บีบชื่อ */
.cc { container-type: inline-size; }
@container (max-width: 500px) {
  .cc:not(.cc--open) .who { flex-basis: calc(100% - 135px); }
  .cc:not(.cc--open) .cc__icon { order: 1; }
  .cc:not(.cc--open) .drc { order: 2; margin-left: auto; }
  .cc:not(.cc--open) .drc ~ .drc { margin-left: 0; }
  .cc:not(.cc--open) .cc__tags { order: 5; }
}
.cc__tags { order: 5; }
</style>
