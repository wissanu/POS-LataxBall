/**
 * จอลูกค้า — ส่งข้อมูล "เฉพาะที่ลูกค้าควรเห็น" จากหน้ารับออเดอร์ใหม่ไปหน้าต่างจอลูกค้า (เบราว์เซอร์เดียวกัน)
 *   ใช้ BroadcastChannel (เรียลไทม์) + localStorage (สำรอง/เปิดหน้าจอลูกค้าทีหลังก็เห็นข้อมูลล่าสุดทันที)
 *   ข้อมูลที่ส่ง: ชื่อลูกค้า · แถว (ลำดับ ชั่ง เข่ง สุทธิ ค่าที่หัก %หัก ราคา/กก. จำนวนเงิน) · น้ำหนักรวม · ยอดรวม — ไม่มีกำไร/DRC%/ต้นทุน/รายละเอียดอื่น
 */
export const CHANNEL = 'pos-customer-display'
const KEY = 'pos.customerDisplay.v1'

export function emptySnapshot() {
  return { v: 1, ts: Date.now(), customer: '', rows: [], totalNet: 0, total: 0, garden: null }
}

let bc = null
const channel = () => { if (!bc && typeof BroadcastChannel !== 'undefined') bc = new BroadcastChannel(CHANNEL); return bc }

export function publish(snap) {
  const data = { ...snap, ts: Date.now() }
  try { localStorage.setItem(KEY, JSON.stringify(data)) } catch { /* เต็ม/ปิดไว้ ไม่เป็นไร */ }
  try { channel()?.postMessage(data) } catch { /* ไม่เป็นไร */ }
}

export function readLast() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); return d && d.v === 1 ? d : null } catch { return null }
}

/** ฟังข้อมูลใหม่ — คืนฟังก์ชันยกเลิก */
export function subscribe(cb) {
  const ch = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null
  const onMsg = (e) => { if (e.data?.v === 1) cb(e.data) }
  const onStorage = (e) => { if (e.key === KEY && e.newValue) { try { const d = JSON.parse(e.newValue); if (d?.v === 1) cb(d) } catch { /* ignore */ } } }
  ch?.addEventListener('message', onMsg)
  window.addEventListener('storage', onStorage)
  return () => { ch?.removeEventListener('message', onMsg); ch?.close(); window.removeEventListener('storage', onStorage) }
}
