import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { orderService } from '@/services/orderService'
import { getErrorMessage } from '@/services/http'
import { useToast } from '@/composables/useToast'
import { formatThaiDate } from '@/utils/dates'
import { useCartStore } from './cart'
import { useArcStore } from './arc'
import { usePriceBoardStore } from './priceBoard'

/**
 * ชะลอบิล — พักบิลที่กรอกค้างไว้ แล้วกดชิปเพื่อกลับมาทำต่อ (เก็บที่เซิร์ฟเวอร์ ปิดเครื่อง/เปลี่ยนเครื่องก็ไม่หาย)
 *  - กดชิปขณะมีของค้างบนแผง = เก็บของเดิมเข้ารายการชะลอให้ก่อน แล้วค่อยเปิดใบที่กด (ไม่มีอะไรหาย)
 *  - แต่ละใบล็อกโหมด arc ของตัวเอง: เปิดใบไหน หน้าจอสลับโหมดตามใบนั้นทันที
 *  - ใบที่ชะลอข้ามวัน เปิดด้วยราคาและวันที่ของวันนั้น
 *  - ออกบิล/ปิดใบที่เรียกมาแล้ว → โหมด arc และวันที่กลับเป็นค่าก่อนเปิดใบนั้น (ลูกค้าถัดไปไม่โดนโหมดของใบก่อน)
 */
export const useHoldsStore = defineStore('holds', () => {
  const cart = useCartStore()
  const arc = useArcStore()
  const board = usePriceBoardStore()
  const toast = useToast()

  const items = ref([])
  const working = ref(false) // กำลังชะลอ/เรียกบิล (กันกดซ้อน)
  let context = null // ค่าก่อนเปิดบิลชะลอ: { date, arc, setDate, setArc }
  let listSeq = 0

  async function load() {
    const my = ++listSeq
    try {
      const list = await orderService.holds.list()
      if (my === listSeq) items.value = list
    } catch { /* โหลดไม่ได้: คงรายการเดิมไว้ รอบหน้าลองใหม่ */ }
  }

  const blocked = () => {
    if (!working.value && !cart.submitting && !arc.busy) return false
    toast.info('กำลังบันทึก รอสักครู่แล้วลองอีกครั้ง')
    return true
  }
  const gone = (e) => e?.response?.status === 404

  /** เก็บของบนแผงเข้ารายการชะลอ แล้วเคลียร์แผง · โยน error ถ้าเก็บไม่สำเร็จ (ของบนแผงยังอยู่ครบ) */
  async function stash() {
    await arc.ensure()
    const data = cart.snapshot({ billDate: board.date, gradeOf: (id) => board.items.find((i) => i.id === id)?.grade ?? null })
    const usesArc = data.summary.arc
    if (cart.holdId) {
      try {
        await orderService.holds.update(cart.holdId, data, usesArc)
      } catch (e) {
        if (gone(e)) { cart.detach(); await load() } // ถูกออกบิล/ลบจากเครื่องอื่น — ไม่สร้างใบใหม่ให้เอง กันออกบิลซ้ำ
        throw e
      }
    } else {
      await orderService.holds.create(data, usesArc)
    }
    cart.reset()
  }

  /** ปุ่ม "ชะลอบิล" */
  async function hold() {
    if (!cart.hasContent || blocked()) return false
    working.value = true
    try {
      await stash()
      toast.success('ชะลอบิลแล้ว — พร้อมรับลูกค้าคนถัดไป')
      return true
    } catch (e) {
      toast.error(getErrorMessage(e, 'ชะลอบิลไม่สำเร็จ'))
      return false
    } finally {
      working.value = false
      await load()
      if (!cart.holdId) await restoreContext()
    }
  }

  // จับคู่บรรทัดกับราคาของวันนั้น: รายการเดิม → เกรด+ราคาเดิม → เกรดเดียวกันที่มีราคาเดียว
  function matchLines(lines) {
    let repriced = false
    const out = []
    for (const l of lines) {
      const same = board.items.filter((i) => i.grade === l.grade)
      const p = board.items.find((i) => i.id === l.productId) ?? same.find((i) => Number(i.price) === l.pricePerKg) ?? (same.length === 1 ? same[0] : null)
      if (!p) return { missing: l.name }
      if (Number(p.price) !== l.pricePerKg) repriced = true
      out.push({ ...l, productId: p.id, name: p.name, productType: p.productType ?? 'CUP_LUMP', pricePerKg: Number(p.price) })
    }
    return { lines: out, repriced }
  }

  /** กดชิป: เรียกบิลที่ชะลอไว้กลับมาทำต่อ */
  async function resume(id) {
    if (id === cart.holdId || blocked()) return
    working.value = true
    try {
      await arc.ensure(true)
      const found = await orderService.holds.get(id) // ดึงก่อน: ถ้าใบนั้นไม่อยู่แล้ว ของบนแผงไม่ถูกแตะ
      if (cart.hasContent) {
        await stash()
        toast.info('เก็บบิลเดิมเข้ารายการชะลอให้แล้ว')
      } else {
        cart.reset()
      }
      context ??= { date: board.selectedDate, arc: arc.enabled }

      const data = found.payload
      const date = data.billDate && data.billDate < board.todayStr ? data.billDate : ''
      context.setDate = date
      if (date !== board.selectedDate || !board.loaded) await board.setDate(date)
      else await board.load({ silent: true })
      if (!board.exists || (date && board.date !== date)) throw new Error(`ยังไม่มีราคารับซื้อ${date ? `ของวันที่ ${formatThaiDate(date)}` : 'ของวันนี้'} — บิลยังอยู่ในรายการชะลอ`)
      const m = matchLines(data.lines ?? [])
      if (m.missing) throw new Error(`ไม่พบราคาของ ${m.missing} ในวันนั้นแล้ว (อาจถูก discard) — บิลยังอยู่ในรายการชะลอ ตั้งราคาเกรดนั้นก่อนแล้วลองใหม่`)

      if (arc.owner && arc.enabled !== found.arc) {
        await arc.toggle()
        if (arc.enabled !== found.arc) throw new Error('สลับโหมด arc ไม่สำเร็จ — บิลยังอยู่ในรายการชะลอ')
        toast.info(found.arc ? 'เปิด arc ตามบิลที่ชะลอไว้' : 'ปิด arc ตามบิลที่ชะลอไว้')
      }
      context.setArc = found.arc
      cart.restore(data, m.lines, id, found.arc)
      if (date) toast.info(`บิลนี้ชะลอข้ามวัน ใช้ราคาและลงวันที่ ${formatThaiDate(date)}`)
      if (m.repriced) toast.info('ราคารับซื้อมีการเปลี่ยนหลังชะลอบิล ระบบใช้ราคาล่าสุดของวันนั้น ตรวจยอดอีกครั้ง')
    } catch (e) {
      if (gone(e)) toast.error('ไม่พบบิลนี้แล้ว (ถูกออกบิลหรือลบจากเครื่องอื่น)')
      else toast.error(getErrorMessage(e, e?.message || 'เปิดบิลที่ชะลอไม่สำเร็จ'))
    } finally {
      working.value = false
      await load()
      if (!cart.holdId) await restoreContext()
    }
  }

  async function remove(id) {
    if (blocked()) return
    working.value = true
    try {
      await orderService.holds.remove(id).catch((e) => { if (!gone(e)) throw e })
      if (id === cart.holdId) cart.reset()
      toast.success('ลบบิลที่ชะลอแล้ว')
    } catch (e) {
      toast.error(getErrorMessage(e, 'ลบบิลที่ชะลอไม่สำเร็จ'))
    } finally {
      working.value = false
      await load()
      if (!cart.holdId) await restoreContext()
    }
  }

  /** คืนโหมด arc และวันที่ เป็นค่าก่อนเปิดบิลชะลอ (ไม่แตะถ้าผู้ใช้เปลี่ยนเองไปแล้ว) */
  async function restoreContext() {
    const c = context
    if (!c) return
    context = null
    if (cart.lines.length) return
    if (c.setDate !== undefined && board.selectedDate === c.setDate && c.setDate !== c.date) await board.setDate(c.date)
    if (arc.owner && c.setArc !== undefined && arc.enabled === c.setArc && arc.enabled !== c.arc) {
      try {
        await arc.toggle()
        toast.info(c.arc ? 'กลับมาเปิด arc เหมือนก่อนเปิดบิลชะลอ' : 'กลับมาปิด arc เหมือนก่อนเปิดบิลชะลอ')
      } catch { toast.error('คืนโหมด arc ไม่สำเร็จ — กด Ctrl+Shift+K เพื่อสลับเอง') }
    }
  }

  // ออกบิล / ล้าง / ขึ้นวันใหม่ → บิลชะลอถูกปิดจากแผง
  watch(() => cart.holdId, async (id, before) => {
    if (working.value || id || !before) return
    await restoreContext()
    await load()
  })

  return { items, working, load, hold, resume, remove }
})
