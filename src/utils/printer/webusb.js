/**
 * พิมพ์ตรงทาง USB จากเบราว์เซอร์ (WebUSB) — ไม่ผ่านไดรเวอร์/หน้าต่างพิมพ์ของระบบ
 * ใช้ได้บน Chrome / Edge และต้องเปิดเว็บด้วย localhost หรือ https
 * อนุญาตเครื่องพิมพ์ครั้งแรกครั้งเดียว เบราว์เซอร์จะจำไว้ให้
 */
const KEY = 'pos.usbPrinter'
const CHUNK = 4096

export const usbSupported = () => typeof navigator !== 'undefined' && !!navigator.usb

const idOf = (d) => `${d.vendorId}:${d.productId}`
export const printerName = (d) => d?.productName || (d ? `USB ${idOf(d)}` : '')

function remember(d) { try { localStorage.setItem(KEY, idOf(d)) } catch { /* ไม่เป็นไร */ } }
function remembered() { try { return localStorage.getItem(KEY) } catch { return null } }

/** หา interface + ช่องส่งข้อมูล (bulk OUT) — เลือก class 7 (เครื่องพิมพ์) ก่อน */
export function findOutEndpoint(configuration) {
  const found = []
  for (const itf of configuration?.interfaces || []) {
    for (const alt of itf.alternates) {
      const ep = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk')
      if (ep) found.push({ interfaceNumber: itf.interfaceNumber, alternateSetting: alt.alternateSetting, endpointNumber: ep.endpointNumber, printer: alt.interfaceClass === 7 })
    }
  }
  return found.find((f) => f.printer) || found[0] || null
}

/** เครื่องที่เคยอนุญาตไว้และเสียบอยู่ (ไม่เด้งหน้าต่างถาม) */
export async function getSavedPrinter() {
  if (!usbSupported()) return null
  const devices = await navigator.usb.getDevices()
  return devices.find((d) => idOf(d) === remembered()) || (devices.length === 1 ? devices[0] : null)
}

/** เปิดหน้าต่างให้เลือกเครื่องพิมพ์ — ต้องเรียกจากการกดปุ่ม */
export async function choosePrinter() {
  if (!usbSupported()) throw new Error('เบราว์เซอร์นี้พิมพ์ USB ตรงไม่ได้ กรุณาใช้ Google Chrome หรือ Edge และเปิดผ่าน localhost หรือ https')
  try {
    const d = await navigator.usb.requestDevice({ filters: [] })
    remember(d)
    return d
  } catch (e) {
    if (e?.name === 'NotFoundError') throw new Error('ยังไม่ได้เลือกเครื่องพิมพ์ (ตรวจว่าเสียบสาย USB และเปิดเครื่องแล้ว)')
    throw e
  }
}

let queue = Promise.resolve()

async function send(bytes) {
  const device = (await getSavedPrinter()) || (await choosePrinter())
  try {
    await device.open()
    if (!device.configuration) await device.selectConfiguration(1)
    const out = findOutEndpoint(device.configuration)
    if (!out) throw new Error('อุปกรณ์ที่เลือกไม่ใช่เครื่องพิมพ์')
    await device.claimInterface(out.interfaceNumber)
    if (out.alternateSetting) await device.selectAlternateInterface(out.interfaceNumber, out.alternateSetting)
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const res = await device.transferOut(out.endpointNumber, bytes.subarray(i, i + CHUNK))
      if (res.status !== 'ok') throw new Error('เครื่องพิมพ์ไม่รับข้อมูล ตรวจกระดาษและฝาเครื่องแล้วลองใหม่')
    }
    remember(device)
  } catch (e) {
    if (e?.name === 'SecurityError' || /claim|access denied|unable to/i.test(e?.message || '')) {
      throw new Error('เปิดเครื่องพิมพ์ไม่ได้ อาจมีโปรแกรมอื่นใช้อยู่ (ลบคิวพิมพ์ค้าง หรือปิดแท็บ POS อื่น แล้วถอด-เสียบสาย USB)')
    }
    throw e
  } finally {
    await device.close().catch(() => {})
  }
}

/** ส่งข้อมูลดิบเข้าเครื่องพิมพ์ (ทำทีละงาน กันข้อมูลสองใบปนกัน) */
export function printUsb(bytes) {
  const job = queue.then(() => send(bytes))
  queue = job.catch(() => {})
  return job
}
