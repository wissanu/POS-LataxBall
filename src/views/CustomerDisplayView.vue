<script setup>
// จอลูกค้า — เปิดเป็นหน้าต่างใหม่แล้วลากไปจอที่ 2 หันหาลูกค้า (ไม่ต้องล็อกอิน ไม่เรียก API: รับข้อมูลที่หน้ารับออเดอร์ใหม่ส่งมาเท่านั้น)
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BRAND } from '@/config/brand'
import { emptySnapshot, readLast, subscribe } from '@/utils/customerDisplay'
import { formatNumber } from '@/utils/format'

const snap = ref(readLast() ?? emptySnapshot())
const lastAt = ref(snap.value.ts)
const live = ref(true)
const body = ref(null)
let off, tick
onMounted(() => {
  off = subscribe((d) => { snap.value = d; lastAt.value = Date.now() })
  tick = setInterval(() => { live.value = true }, 15000)
  document.documentElement.classList.add('cd-html')
})
onBeforeUnmount(() => { off?.(); clearInterval(tick); document.documentElement.classList.remove('cd-html') })

const rows = computed(() => snap.value.rows ?? [])
const hasDeduct = computed(() => rows.value.some((r) => r.deduct > 0))
const idle = computed(() => !rows.value.length)
// เลื่อนไปแถวล่าสุดเมื่อมีแถวใหม่
watch(() => rows.value.length, async () => { await nextTick(); body.value?.scrollTo({ top: body.value.scrollHeight, behavior: 'smooth' }) })

const n = (v) => formatNumber(v)
const isFull = ref(false)
function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen?.()
}
document.addEventListener('fullscreenchange', () => { isFull.value = !!document.fullscreenElement })
</script>

<template>
  <main class="cd">
    <header class="cd__top">
      <div class="cd__who"><span>ลูกค้า</span><b>{{ snap.customer || '—' }}</b></div>
      <button type="button" class="cd__full" :aria-label="isFull ? 'ออกจากเต็มจอ' : 'เต็มจอ'" @click="toggleFull">{{ isFull ? 'ออกจากเต็มจอ' : 'เต็มจอ (F11)' }}</button>
    </header>

    <section v-if="idle" class="cd__idle">
      <h1>ยินดีต้อนรับ</h1>
      <p>{{ BRAND.name }}</p>
    </section>

    <section v-else class="cd__card">
      <div ref="body" class="cd__scroll">
        <table class="cd__tb">
          <thead>
            <tr><th class="c">ลำดับ</th><th>น้ำหนักชั่ง (กก.)</th><th>น้ำหนักเข่ง (กก.)</th><th>น้ำหนักสุทธิ (กก.)</th><th>ราคา/กก.</th><th>จำนวนเงิน (บาท)</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.n">
              <td class="c">{{ r.n }}</td>
              <td>{{ n(hasDeduct ? r.gross - (r.deduct || 0) : r.gross) }}</td>
              <td>{{ n(r.tare) }}</td><td class="strong">{{ n(r.net) }}</td><td>{{ n(r.price) }}</td><td class="strong">{{ n(r.amount) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <footer class="cd__sum">
        <div class="cd__tot">
          <span>น้ำหนักรวม</span><b>{{ n(snap.totalNet) }}<em>กก.</em></b>
        </div>
        <div v-if="snap.garden" class="cd__tot cd__tot--cut">
          <span>หัก</span><b>{{ n(snap.garden.cutPct) }}%</b>
          <small>จากยอดเต็ม {{ n(snap.garden.full) }}</small>
        </div>
        <div class="cd__tot cd__tot--money">
          <span>จำนวนเงิน</span><b>{{ n(snap.total) }}<em>บาท</em></b>
        </div>
      </footer>
    </section>
  </main>
</template>

<style>
html.cd-html, html.cd-html body { background: #0f172a; }
</style>
<style scoped>
.cd { min-height: 100vh; display: flex; flex-direction: column; gap: 18px; padding: 22px 32px 28px; background: linear-gradient(160deg, #0f172a 0%, #1e293b 100%); color: #f8fafc; font-family: inherit; }
.cd__top { display: flex; align-items: flex-end; gap: 28px; }
.cd__who { display: flex; align-items: baseline; gap: 18px; line-height: 1.15; } .cd__who span { font-size: 30px; font-weight: 800; color: #93c5fd; } .cd__who b { font-size: 46px; font-weight: 800; }
.cd__full { margin-left: auto; padding: 6px 14px; border-radius: 9999px; border: 1px solid #334155; color: #94a3b8; font-size: 13px; opacity: .55; transition: opacity .2s; } .cd__full:hover { opacity: 1; color: #fff; }
.cd__idle { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 8px; } .cd__idle h1 { font-size: 72px; font-weight: 800; margin: 0; } .cd__idle p { font-size: 30px; color: #93c5fd; margin: 0; }
.cd__card { flex: 1; min-height: 0; display: flex; flex-direction: column; background: #fff; color: #0f172a; border-radius: 22px; overflow: hidden; box-shadow: 0 30px 60px -30px rgba(0, 0, 0, .6); }
.cd__scroll { flex: 1; min-height: 0; overflow: auto; max-height: calc(100vh - 330px); }
.cd__tb { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.cd__tb thead th { position: sticky; top: 0; background: #1d4ed8; color: #fff; font-size: 20px; font-weight: 700; padding: 14px 18px; text-align: right; white-space: nowrap; } .cd__tb thead th:first-child { text-align: center; width: 110px; }
.cd__tb td { text-align: right; font-size: 34px; padding: 12px 18px; border-bottom: 1px solid #e2e8f0; } .cd__tb td.c { text-align: center; color: #64748b; } .cd__tb td.strong { font-weight: 800; }
.cd__tb tbody tr:nth-child(even) td { background: #f8fafc; } .cd__tb tbody tr:last-child td { background: #eff6ff; }
.cd__sum { display: flex; justify-content: flex-end; align-items: flex-end; gap: 48px; padding: 16px 28px; background: #f1f5f9; border-top: 3px solid #1d4ed8; flex-wrap: wrap; }
.cd__tot { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.1; } .cd__tot span { font-size: 18px; color: #475569; }
.cd__tot b { font-size: 54px; font-weight: 800; font-variant-numeric: tabular-nums; } .cd__tot b em { font-style: normal; font-size: 22px; font-weight: 600; color: #64748b; margin-left: 8px; }
.cd__tot--cut b { font-size: 54px; color: #b45309; } .cd__tot--cut small { font-size: 16px; color: #64748b; margin-top: 2px; }
.cd__tot--money b { font-size: 76px; color: #15803d; } 
@media (max-width: 900px) { .cd { padding: 14px; } .cd__tb td { font-size: 22px; padding: 8px 10px; } .cd__tb thead th { font-size: 14px; padding: 8px 10px; } .cd__who b { font-size: 26px; } .cd__tot b { font-size: 34px; } .cd__tot--money b { font-size: 46px; } .cd__scroll { max-height: calc(100vh - 260px); } }
</style>
