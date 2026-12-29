// คีย์ลัดเปิด/ปิด arc: Ctrl + Shift + K  หรือ  Ctrl + Shift + า
//  - เช็กจากตำแหน่งแป้น (e.code === 'KeyK') ก่อน → ใช้ได้ทั้งตอนคีย์บอร์ดเป็นภาษาอังกฤษและภาษาไทย (แป้นเดียวกัน)
//  - เผื่อกรณี e.code ไม่มา/ไม่ตรง: ดูตัวอักษรที่พิมพ์ได้ (k / K / า)
//  - ต้องกด Ctrl + Shift เท่านั้น (ไม่มี Alt/Meta ปน) เพื่อไม่ชนคีย์ลัดอื่นของระบบ/เบราว์เซอร์
export function isArcShortcut(e) {
  if (!e || !e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey) return false
  if (e.code === 'KeyK') return true
  const k = String(e.key ?? '')
  return k.toLowerCase() === 'k' || k === 'า'
}
