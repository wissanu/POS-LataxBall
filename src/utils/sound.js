/**
 * เสียงแจ้งเตือน "ชั่งเสร็จแล้ว" — สังเคราะห์ด้วย Web Audio (ไม่ต้องมีไฟล์เสียง · ไม่ต้องโหลดอะไรเพิ่ม)
 *   ใช้ตอนเครื่องชั่งอ่านค่านิ่งแล้วระบบกรอกน้ำหนัก + Tab ให้อัตโนมัติ เพื่อให้คนชั่งที่อยู่อีกจุดรู้ว่าชั่งเสร็จ
 *   ทุกเสียงออกแบบให้นุ่ม ไม่แหลม ไม่ดังกระชาก (เสียงเดียว/ไม่เกิน ~1.5 วินาที)
 *   Jingle Bells เป็นทำนองสาธารณสมบัติ (ปี 1857) · เสียงเก็บตามเครื่อง ไม่ใช่ตามผู้ใช้ — ดู stores/sound.js
 */
export const SOUNDS = [
  { id: 'chime', group: 'ปกติ', label: 'ดิงดอง', desc: 'สองโน้ตสั้น ๆ นุ่ม ๆ (เสียงปกติ)' },
  { id: 'ding', group: 'ปกติ', label: 'ดิง', desc: 'โน้ตเดียว เบาที่สุด' },
  { id: 'xmas-bells', group: 'คริสต์มาส', label: 'ระฆังคริสต์มาส', desc: 'ระฆังไล่เสียงขึ้นแบบประกายวิบวับ' },
  { id: 'jingle', group: 'คริสต์มาส', label: 'Jingle Bells', desc: 'จิงเกิ้ลเบลล์ จิงเกิ้ลเบลล์ (ท่อนสั้น)' },
  { id: 'sleigh', group: 'คริสต์มาส', label: 'กระดิ่งเลื่อนหิมะ', desc: 'กรุ๋งกริ๋ง เบา ๆ ไม่มีทำนอง' },
  { id: 'off', group: 'ปิด', label: 'ปิดเสียง', desc: 'ไม่มีเสียงแจ้ง' },
]
export const DEFAULT_SOUND = 'xmas-bells'
export const isSoundId = (id) => SOUNDS.some((s) => s.id === id)

const N = { E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1567.98 }

/** โน้ตระฆังหนึ่งตัว: โทนพื้น + ฮาร์โมนิกส่วนบนที่จางเร็วกว่า → ได้เสียงกังวานแบบระฆังเล็ก ๆ (ไม่แหลมเพราะส่วนบนเบามาก) */
function bell(ctx, dest, freq, t, dur, vol = 0.5) {
  const partials = [[1, 1, 1], [2.0, 0.28, 0.55], [2.76, 0.14, 0.35], [4.1, 0.05, 0.2]] // [อัตราส่วนความถี่, ความดัง, อัตราส่วนเวลาที่จาง]
  for (const [ratio, amp, life] of partials) {
    const osc = ctx.createOscillator(), g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq * ratio
    const end = t + dur * life
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(vol * amp, t + 0.006)       // เริ่มนุ่ม ไม่ "ป๊อก"
    g.gain.exponentialRampToValueAtTime(0.0001, end)
    osc.connect(g).connect(dest)
    osc.start(t); osc.stop(end + 0.05)
  }
}

/** กระดิ่งเลื่อน: เสียงรบกวนช่วงสูงที่กรองแล้ว สั้น ๆ ซ้ำหลายครั้งแล้วเบาลง */
function jingleBurst(ctx, dest, t, vol) {
  const len = Math.floor(ctx.sampleRate * 0.09)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource(); src.buffer = buf
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 2.2
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(vol, t + 0.004)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
  src.connect(bp).connect(g).connect(dest)
  src.start(t)
  // เติมโทนระฆังเล็กมาก ๆ ให้เสียงดูเป็นกระดิ่งมากกว่าเสียงซ่า
  bell(ctx, dest, 2637, t, 0.35, vol * 0.25)
}

const RECIPES = {
  ding: (ctx, d, t) => { bell(ctx, d, N.A5, t, 1.1, 0.42); return 1.2 },
  chime: (ctx, d, t) => { bell(ctx, d, N.G5, t, 0.9, 0.4); bell(ctx, d, N.C6, t + 0.2, 1.3, 0.4); return 1.6 },
  'xmas-bells': (ctx, d, t) => {
    ;[N.G5, N.C6, N.E6, N.G6].forEach((f, i) => bell(ctx, d, f, t + i * 0.13, 1.5 - i * 0.1, 0.34))
    return 1.9
  },
  jingle: (ctx, d, t) => {
    // "จิง-เกิ้ล เบลล์" ×2 (E E E · E E E)
    const seq = [[0, 0.16], [0.17, 0.16], [0.34, 0.4], [0.82, 0.16], [0.99, 0.16], [1.16, 0.5]]
    seq.forEach(([at, len]) => bell(ctx, d, N.E5, t + at, len + 0.5, 0.4))
    return 1.9
  },
  sleigh: (ctx, d, t) => {
    ;[0, 0.07, 0.15, 0.24, 0.36, 0.5].forEach((at, i) => jingleBurst(ctx, d, t + at, 0.8 * (1 - i * 0.12)))
    return 0.8
  },
}

/** เล่นเสียง `id` ลงบน ctx/dest (ใช้ได้ทั้ง AudioContext จริงและ OfflineAudioContext สำหรับทดสอบ) — คืนความยาวโดยประมาณ (วินาที) */
export function renderSound(id, ctx, dest, t = ctx.currentTime) {
  const r = RECIPES[id]
  return r ? r(ctx, dest, t + 0.02) : 0
}

// ---- เล่นจริง ----------------------------------------------------------------------------------
let ctx = null
let master = null

function ensureContext() {
  if (ctx) return ctx
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)
  if (!AC) return null
  ctx = new AC()
  master = ctx.createGain()
  const comp = ctx.createDynamicsCompressor() // กันเสียงซ้อนกันแล้วดังเกิน
  master.connect(comp).connect(ctx.destination)
  return ctx
}

/** เบราว์เซอร์ไม่ให้เล่นเสียงจนกว่าผู้ใช้จะแตะหน้าเว็บอย่างน้อยหนึ่งครั้ง → ปลดล็อกตั้งแต่การคลิก/กดแป้นครั้งแรก (เช่น ตอนกดเปิดหน้าต่างกรอกน้ำหนัก) */
export function unlockAudio() {
  const c = ensureContext()
  if (c && c.state === 'suspended') c.resume().catch(() => {})
}
if (typeof window !== 'undefined') {
  const onGesture = () => { unlockAudio(); if (ctx?.state === 'running') for (const ev of ['pointerdown', 'keydown']) window.removeEventListener(ev, onGesture, true) }
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, onGesture, true)
}

/** @param {string} id รหัสเสียง · @param {number} volume 0–1 */
export function playSound(id, volume = 0.7) {
  if (id === 'off' || !RECIPES[id]) return false
  const c = ensureContext()
  if (!c) return false
  try {
    if (c.state === 'suspended') c.resume().catch(() => {})
    master.gain.value = Math.max(0, Math.min(1, volume))
    renderSound(id, c, master)
    return true
  } catch (e) {
    console.error('playSound', e)
    return false
  }
}
