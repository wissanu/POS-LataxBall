<script setup>
// แถวลูกค้า 1 ราย: ย่อ/ขยายได้
//   ย่อ  : ชื่อ · DRC% เฉลี่ย · ปุ่มไอคอนเล็ก "ประเมินราคา"
//   ขยาย : DRC% และราคารับซื้อรายรอบที่ขายโรงงาน (พร้อมวันที่ซื้อ) + ค่าเฉลี่ย · comment ตอนรับซื้อ · ช่อง note เฝ้าระวังลูกค้า · ปุ่ม "ประเมินราคา" ปกติ
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import CustomerProfile from './CustomerProfile.vue'
import { customerStatsService } from '@/services/customerStatsService'
import { getErrorMessage } from '@/services/http'
import { useToast } from '@/composables/useToast'
import { formatThaiDate } from '@/utils/dates'
import { formatKg, formatMoney, formatNumber, firstLetter } from '@/utils/format'

const props = defineProps({ c: { type: Object, required: true }, tone: { type: String, default: 'idle' }, typeLabel: { type: String, default: '' }, confLabel: { type: String, default: '' }, noConf: { type: String, default: '' } })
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
const rounds = computed(() => detail.value?.rounds ?? [])
const avgDrc = computed(() => (props.c.drcPct == null ? null : props.c.drcPct))
const dates = (r) => r.buyDates.map((d) => formatThaiDate(d)).join(', ')
const trendTxt = (t) => (t == null ? '' : `${t > 0 ? '▲' : t < 0 ? '▼' : '='} ${formatNumber(Math.abs(t))} จุด`)
</script>

<template>
  <div class="cc" :class="[`cc--${tone}`, { 'cc--open': open }]">
    <div class="cc__head" role="button" tabindex="0" :aria-expanded="open" :aria-label="`${c.name} — ${open ? 'ย่อ' : 'ขยาย'}`" @click="toggle" @keydown.enter.prevent="toggle" @keydown.space.prevent="toggle">
      <AppIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="16" class="cc__chev" />
      <span class="av">{{ firstLetter(c.name) }}</span>
      <span class="who">
        <b>{{ c.name }} <span v-if="c.note" class="cc__flag" title="มี note เฝ้าระวัง"><AppIcon name="message" :size="12" /> note</span></b>
        <small>{{ typeLabel }} · ขายให้ร้าน {{ c.orders }} ใบ · {{ formatKg(c.boughtKg) }} · ล่าสุด {{ c.lastBuyDate }}</small>
        <CustomerProfile v-if="!open" :customer="c" compact />
      </span>
      <span class="drc">
        <template v-if="c.drcPct != null">
          <b>{{ formatNumber(c.drcPct) }}%</b>
          <small>{{ confLabel }} · {{ c.lots }} ล็อต<template v-if="c.trendPct != null"> · <i :class="c.trendPct < 0 ? 'dn' : 'up'">{{ trendTxt(c.trendPct) }}</i></template></small>
        </template>
        <template v-else><b class="na">–</b><small>{{ noConf }}</small></template>
      </span>
      <!-- ย่อ: ปุ่มไอคอนเล็ก เรียกหน้า "ประเมินราคา" เดิม -->
      <button v-if="!open" type="button" class="cc__icon" title="ประเมินราคา" aria-label="ประเมินราคา" @click.stop="emit('estimate', c)"><AppIcon name="cash" :size="16" /></button>
    </div>

    <div v-if="open" class="cc__body">
      <CustomerProfile :customer="c" />

      <div class="cc__sum">
        <span>DRC% เฉลี่ย <b>{{ avgDrc == null ? '–' : `${formatNumber(avgDrc)}%` }}</b></span>
        <span>ราคารับซื้อเฉลี่ย <b>{{ detail?.avgBuyPrice == null ? '–' : `${formatNumber(detail.avgBuyPrice)} บาท/กก.` }}</b></span>
        <span>เฉลี่ยตรง ๆ (เทียบ) <b>{{ c.simplePct == null ? '–' : `${formatNumber(c.simplePct)}%` }}</b></span>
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
.cc__head { display: flex; align-items: center; gap: 12px; padding: 12px 14px; cursor: pointer; } .cc__head:hover { background: var(--slate-50); }
.cc__chev { color: var(--slate-400); flex: none; }
.av { flex: none; width: 38px; height: 38px; border-radius: 9999px; background: var(--blue-50); color: var(--blue-700); display: grid; place-items: center; font-weight: 800; }
.who { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.who b { font-size: 14px; color: var(--slate-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .who small, .drc small { font-size: 11px; color: var(--slate-500); }
.cc__flag { margin-left: 6px; display: inline-flex; align-items: center; gap: 3px; padding: 0 7px; border-radius: 9999px; background: var(--amber-50); color: #b45309; font-size: 10.5px; font-weight: 700; vertical-align: middle; }
.drc { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; text-align: right; }
.drc b { font-size: 20px; font-weight: 800; color: var(--slate-900); } .drc b.na { color: var(--slate-400, #94a3b8); }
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
.cc__note { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 700; color: var(--slate-700); }
.cc__note textarea { width: 100%; padding: 8px 10px; border: 1px solid var(--slate-200); border-radius: 10px; font: inherit; font-size: 13px; font-weight: 400; resize: vertical; }
.cc__act { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.cc__btn { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 10px; background: var(--blue-600); color: #fff; font-size: 13px; font-weight: 700; } .cc__btn:hover { filter: brightness(.95); }
.cc__btn--soft { background: var(--slate-100); color: var(--slate-700); } .cc__btn:disabled { opacity: .45; cursor: not-allowed; }
</style>
