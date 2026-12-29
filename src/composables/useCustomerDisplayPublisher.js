import { computed, onBeforeUnmount, watch } from 'vue'
import { useCartStore } from '@/stores/cart'
import { useArcStore } from '@/stores/arc'
import { deductFor, soakPctOf } from '@/utils/arc-calc'
import { emptySnapshot, publish } from '@/utils/customerDisplay'
import { round2, toNumber } from '@/utils/format'

/**
 * ส่งข้อมูลของ panel ขวา (ตะกร้า) ไปจอลูกค้าทุกครั้งที่เปลี่ยน — ใช้ในหน้ารับออเดอร์ใหม่
 *   ชั่ง = ตามตาชั่ง · เข่ง · หัก (เฉพาะใบที่ใช้ arc) · สุทธิ = ชั่ง − เข่ง − หัก
 *   น้ำหนักรวม = ผลรวมน้ำหนักสุทธิที่แสดง · จำนวนเงิน = น้ำหนักสุทธิที่แสดง × ราคา
 */
/**
 * ข้อมูลที่ลูกค้าเห็น (เฉพาะ ชื่อ · แถว · น้ำหนักรวม · ยอด) — แยกเป็นฟังก์ชันเพื่อทดสอบได้
 *   แถว = รายการที่บันทึกในตะกร้าแล้ว (ยกเว้นเกรดที่กำลังเปิดหน้าต่างกรอกน้ำหนักอยู่) + แถวที่กด Tab ผ่านแล้วในหน้าต่างนั้น → จอลูกค้าขึ้นทีละแถวที่กด Tab
 *   สวน: แถวแสดงราคาเต็ม ท้ายตารางมี "หัก x%" และยอดเงินเป็นส่วนที่จ่ายจริง (เต็ม × (100−x)%… ตามส่วนแบ่งที่ตั้งไว้)
 */
export function buildSnapshot(cart) {
  const arcStore = useArcStore()
  const arcOn = arcStore.active && cart.arcOn
  const name = (cart.customerType === 'member' ? cart.member?.name : cart.cleanName) || ''
  const live = cart.liveGroup
  const items = []
  for (const l of cart.lines) {
    if (live && l.productId === live.productId) continue // เกรดนี้กำลังแก้ในหน้าต่าง → ใช้แถวสดแทน
    if (toNumber(l.gross) > 0) items.push({ gross: toNumber(l.gross), tare: Math.min(cart.tareOf(l), toNumber(l.gross)), price: Number(l.pricePerKg), cup: (l.productType ?? 'CUP_LUMP') !== 'FOAM' })
  }
  if (live) for (const r of live.rows) items.push({ gross: toNumber(r.gross), tare: Math.min(toNumber(r.tare), toNumber(r.gross)), price: Number(live.price), cup: live.productType !== 'FOAM' })
  const rows = items.map((it, i) => {
    const net = round2(Math.max(0, it.gross - it.tare))
    // ชั่ง = ตามตาชั่ง · เข่ง · หัก = น้ำหนักที่ arc หัก · สุทธิ = ชั่ง − เข่ง − หัก (ลูกค้าเห็นครบทุกค่า)
    const d = arcOn && it.cup ? deductFor(net, cart.arcMult, arcStore.config, soakPctOf(cart.dryness, arcStore.config)) : null
    const shownNet = d ? round2(d.payable) : net
    const deduct = round2(net - shownNet)
    return {
      n: i + 1, gross: round2(it.gross), tare: round2(it.tare), net: shownNet,
      price: round2(it.price), amount: round2(shownNet * it.price),
      ...(deduct > 0 ? { deduct } : {}),
    }
  })
  if (!rows.length) return { ...emptySnapshot(), customer: name }
  const sum = (k) => round2(rows.reduce((s, r) => s + r[k], 0))
  const gross = sum('amount')
  // สวน: ลูกจ้างได้ตามส่วนแบ่ง (sharePct%) ของผลผลิต → แสดง "หัก (100 − sharePct)%" และยอดเป็นราคาที่จ่ายจริง · ใบอื่น ๆ ไม่มีบรรทัดปรับยอดใด ๆ
  const garden = cart.customerType === 'garden' && cart.sharePctValid
  const share = garden ? toNumber(cart.sharePct) : 100
  const total = garden ? round2((gross * share) / 100) : gross
  return { v: 1, customer: name, rows, totalNet: sum('net'), total, garden: garden ? { cutPct: round2(100 - share), full: gross } : null }
}

export function useCustomerDisplayPublisher() {
  const cart = useCartStore()
  const snapshot = computed(() => buildSnapshot(cart))
  watch(snapshot, (s) => publish(s), { deep: true, immediate: true })
  onBeforeUnmount(() => publish(emptySnapshot()))
}
