export const PROFILES = {
    A: { label: 'ก. 5%', anchors: [3, 3.5, 4, 4.5] },
    B: { label: 'ข. 7.5%', anchors: [4.5, 5.25, 6, 6.75] },
    C: { label: 'ค. 10%', anchors: [6, 7, 8, 9] },
};
const W = [60, 70, 80, 90];
export function defaultConfig(profile = 'B') {
    const p = PROFILES[profile] ?? PROFILES.B;
    return {
        stdDrcPct: 54, margin: 1, tolerance: 0.1,
        anchors: W.map((w, i) => ({ w, kg: p.anchors[i] })),
        minKg: 3, maxPct: 15,
        dryness: [-10, -5, 0, 10, 25], soakPct: 15, porosity: [0, 0, 0, 5, 10],
        knife: [{ min: 1, extra: 0 }, { min: 6, extra: 5 }, { min: 11, extra: 10 }],
        overnight: 20,
        drc: { sensitivity: 1, cap: 25, minLots: 2 },
        extraMin: -20, extraMax: 50,
        assumeBasketKg: 65, profile,
    };
}
const num = (v, d, lo = -1e9, hi = 1e9) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
/** รวมค่าที่เก็บไว้ (บางส่วนก็ได้) เข้ากับค่าเริ่มต้น พร้อมจำกัดช่วง — ใช้ทั้งตอนอ่านและตอนบันทึก */
export function mergeConfig(raw) {
    const d = defaultConfig(typeof raw?.profile === 'string' && PROFILES[raw.profile] ? raw.profile : 'B');
    const c = raw && typeof raw === 'object' ? raw : {};
    const arr5 = (a, dd) => (Array.isArray(a) && a.length === 5 ? a.map((x, i) => num(x, dd[i], -50, 200)) : dd);
    const anchors = Array.isArray(c.anchors) && c.anchors.length >= 2
        ? c.anchors.map((a, i) => ({ w: num(a?.w, W[i] ?? 100, 1, 500), kg: num(a?.kg, d.anchors[i]?.kg ?? 5, 0, 100) })).sort((a, b) => a.w - b.w).slice(0, 8)
        : d.anchors;
    const knife = Array.isArray(c.knife) && c.knife.length
        ? c.knife.map((k) => ({ min: Math.round(num(k?.min, 1, 1, 20)), extra: num(k?.extra, 0, -50, 200) })).sort((a, b) => a.min - b.min).slice(0, 6)
        : d.knife;
    return {
        stdDrcPct: num(c.stdDrcPct, d.stdDrcPct, 1, 100), margin: num(c.margin, d.margin, -20, 20), tolerance: num(c.tolerance, d.tolerance, 0, 5),
        anchors, minKg: num(c.minKg, d.minKg, 0, 50), maxPct: num(c.maxPct, d.maxPct, 1, 50),
        dryness: arr5(c.dryness, d.dryness), soakPct: num(c.soakPct, d.soakPct, 1, 50), porosity: arr5(c.porosity, d.porosity), knife,
        overnight: num(c.overnight, d.overnight, -50, 200),
        drc: { sensitivity: num(c.drc?.sensitivity, d.drc.sensitivity, 0, 5), cap: num(c.drc?.cap, d.drc.cap, 0, 100), minLots: Math.round(num(c.drc?.minLots, d.drc.minLots, 1, 50)) },
        extraMin: num(c.extraMin, d.extraMin, -90, 0), extraMax: num(c.extraMax, d.extraMax, 0, 300),
        assumeBasketKg: num(c.assumeBasketKg, d.assumeBasketKg, 10, 200), profile: typeof c.profile === 'string' ? c.profile.slice(0, 20) : d.profile,
    };
}
/** หักตามตาราง (ก่อนคูณปัจจัย) — เส้นตรงระหว่างจุดยึด */
export function baseDeduct(w, cfg) {
    const a = cfg.anchors;
    if (!(w > 0) || !a.length)
        return 0;
    if (w <= a[0].w)
        return (a[0].kg * w) / a[0].w;
    for (let i = 1; i < a.length; i++) {
        if (w <= a[i].w)
            return a[i - 1].kg + ((a[i].kg - a[i - 1].kg) * (w - a[i - 1].w)) / (a[i].w - a[i - 1].w);
    }
    const n = a.length;
    const slope = n >= 2 ? (a[n - 1].kg - a[n - 2].kg) / (a[n - 1].w - a[n - 2].w) : a[n - 1].kg / a[n - 1].w;
    return a[n - 1].kg + slope * (w - a[n - 1].w);
}
/** ระดับความแห้ง "อมน้ำขั้นสุด" (ยางแต่ง) */
export const SOAKED_LEVEL = 6;
export const soakPctOf = (dryness, cfg) => (dryness === SOAKED_LEVEL ? cfg.soakPct ?? 15 : null);
export function extrasFor(f, cfg) {
    const dryness = f.dryness && f.dryness >= 1 && f.dryness <= 5 ? cfg.dryness[f.dryness - 1] : 0;
    const porosity = f.porosity && f.porosity >= 1 && f.porosity <= 5 ? cfg.porosity[f.porosity - 1] : 0;
    let knife = 0;
    if (f.knifeCount && f.knifeCount > 0)
        for (const k of cfg.knife)
            if (f.knifeCount >= k.min)
                knife = k.extra;
    const overnight = f.overnight ? cfg.overnight : 0;
    let drc = 0;
    if (f.custDrcPct != null && f.shopDrcPct != null && f.shopDrcPct > 0 && (f.custLots ?? 0) >= cfg.drc.minLots) {
        const gap = ((f.shopDrcPct - f.custDrcPct) / f.shopDrcPct) * 100;
        drc = Math.min(cfg.drc.cap, Math.max(0, gap * cfg.drc.sensitivity));
    }
    const raw = dryness + porosity + knife + overnight + drc;
    const total = Math.min(cfg.extraMax, Math.max(cfg.extraMin, raw));
    const q = (v) => r2(v);
    return { parts: { dryness: q(dryness), porosity: q(porosity), knife: q(knife), overnight: q(overnight), drc: q(drc) }, total: q(total), multiplier: r3(1 + total / 100), soakPct: soakPctOf(f.dryness, cfg) };
}
/** หักของตะกร้า 1 ใบ (กก.) · soakPct (เฉพาะอมน้ำขั้นสุด) = หักอย่างน้อย % นี้ของน้ำหนัก ไม่ถูกจำกัดด้วย maxPct และไม่น้อยกว่าที่หักตามปกติ */
export function deductFor(w, multiplier, cfg, soakPct = null) {
    if (!(w > 0))
        return { base: 0, deduct: 0, payable: 0 };
    const base = baseDeduct(w, cfg);
    let d = Math.max(cfg.minKg, base * multiplier);
    d = Math.min(d, Math.max(cfg.minKg, (w * cfg.maxPct) / 100));
    if (soakPct)
        d = Math.max(d, (w * soakPct) / 100);
    d = Math.min(d, w);
    d = r1(d);
    return { base: r2(base), deduct: d, payable: r3(w - d) };
}
export function calcLot(rows, multiplier, cfg, soakPct = null) {
    const out = rows.map((r) => {
        const net = Math.max(0, r3(r.gross - r.tare));
        const d = deductFor(net, multiplier, cfg, soakPct);
        return { gross: r.gross, tare: Math.min(r.tare, r.gross), net, base: d.base, deduct: d.deduct, payable: d.payable };
    });
    const net = r3(out.reduce((s, r) => s + r.net, 0)), deduct = r3(out.reduce((s, r) => s + r.deduct, 0));
    return { rows: out, net, deduct, payable: r3(net - deduct), rate: net > 0 ? deduct / net : 0 };
}
/** เพดานราคารับซื้อ (บาท/กก. ยางจริง) = ราคาโรงงาน x DRC มาตรฐาน + ส่วนเพิ่ม · whole = ปัดลงเป็นบาทถ้วน (ราคาหน้าร้าน) */
export function ceilingOf(factoryPrice, cfg) {
    const raw = r2((factoryPrice * cfg.stdDrcPct) / 100 + cfg.margin);
    return { raw, whole: Math.floor(raw + 1e-9) };
}
/** ราคาแจ้งที่ต้องใช้เพื่อให้ราคาจริง = target เมื่อหักอัตรา rate */
export const neededPosted = (target, rate) => (rate < 1 ? r2(target / (1 - rate)) : target);
/** ราคาจริงต่อ กก. ยางจริง เมื่อแจ้ง posted และหักอัตรา rate */
export const effectivePrice = (posted, rate) => r2(posted * (1 - rate));
/** เงินของตะกร้า */
export const lineAmount = (payable, posted) => r2(payable * posted);
export function estimate(grades, e, cfg) {
    const w = e.avgNetKg > 0 ? e.avgNetKg : cfg.assumeBasketKg;
    const d = deductFor(w, e.multiplier, cfg, e.soakPct);
    const rate = d.deduct / w;
    const ceiling = e.factoryPrice != null && e.factoryPrice > 0 ? ceilingOf(e.factoryPrice, cfg) : null;
    const limit = ceiling ? Math.min(r2(e.target + cfg.tolerance), ceiling.raw) : r2(e.target + cfg.tolerance);
    const n = Math.max(1, e.baskets);
    const rows = [...grades].sort((a, b) => b.price - a.price).map((g) => {
        const eff = effectivePrice(g.price, rate);
        return { id: g.id, code: g.code, name: g.name, posted: g.price, eff, money: r2(d.payable * n * g.price), over: eff > limit + 1e-9, withinTarget: eff <= e.target + 1e-9, recommended: false };
    });
    const ok = rows.filter((r) => !r.over);
    if (ok.length) {
        const best = ok.reduce((m, r) => (r.eff > m.eff ? r : m), ok[0]);
        best.recommended = true;
    }
    const rec = rows.find((r) => r.recommended);
    const sens = [60, 70, 80].map((kg) => {
        const dd = deductFor(kg, e.multiplier, cfg, e.soakPct), rt = dd.deduct / kg;
        return { kg, rate: rt, effOfRecommended: rec ? effectivePrice(rec.posted, rt) : null };
    });
    return { deductPerBasket: d.deduct, rate, payablePerBasket: d.payable, needed: neededPosted(e.target, rate), limit, ceiling, targetOverCeiling: !!ceiling && e.target > ceiling.raw + 1e-9, rows, sensitivity: sens };
}
