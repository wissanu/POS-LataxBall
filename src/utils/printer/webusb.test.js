import { describe, expect, it, vi, afterEach } from 'vitest'
import { findOutEndpoint, printUsb } from './webusb'

const config = {
  interfaces: [{ interfaceNumber: 0, alternates: [{ alternateSetting: 0, interfaceClass: 7, endpoints: [{ direction: 'in', type: 'bulk', endpointNumber: 1 }, { direction: 'out', type: 'bulk', endpointNumber: 2 }] }] }],
}

describe('webusb', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('เลือกช่อง bulk OUT ของ interface เครื่องพิมพ์', () => {
    expect(findOutEndpoint(config)).toMatchObject({ interfaceNumber: 0, endpointNumber: 2 })
    expect(findOutEndpoint({ interfaces: [] })).toBeNull()
  })

  it('ส่งข้อมูลครบทุกไบต์ตามลำดับ แล้วปิดอุปกรณ์', async () => {
    const sent = []
    const device = {
      vendorId: 1, productId: 2, configuration: config,
      open: vi.fn(async () => {}), claimInterface: vi.fn(async () => {}), close: vi.fn(async () => {}),
      transferOut: vi.fn(async (_ep, chunk) => { sent.push(...chunk); return { status: 'ok' } }),
    }
    vi.stubGlobal('navigator', { usb: { getDevices: async () => [device] } })
    const bytes = Uint8Array.from({ length: 10000 }, (_, i) => i % 251)
    await printUsb(bytes)
    expect(sent).toEqual([...bytes])
    expect(device.claimInterface).toHaveBeenCalledWith(0)
    expect(device.close).toHaveBeenCalled()
  })
})
