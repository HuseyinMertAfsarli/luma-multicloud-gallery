const jpegFrames = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

export function readImageDimensions(bytes: Uint8Array, type: string): [number, number] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4))
  if (type === 'image/png' && bytes.length >= 33 && view.getUint32(8) === 13 && tag(12) === 'IHDR') {
    return [view.getUint32(16), view.getUint32(20)]
  }
  if (type === 'image/jpeg') {
    let offset = 2
    while (offset + 3 < bytes.length && bytes[offset] === 0xff) {
      while (bytes[offset] === 0xff) offset += 1
      const marker = bytes[offset++]
      if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) break
      const length = view.getUint16(offset)
      if (length < 2 || offset + length > bytes.length) break
      if (jpegFrames.has(marker) && length >= 8) {
        return [view.getUint16(offset + 5), view.getUint16(offset + 3)]
      }
      offset += length
    }
  }
  if (type === 'image/webp' && bytes.length >= 25) {
    const chunk = tag(12)
    const length = view.getUint32(16, true)
    if (length <= bytes.length - 20 && length + 20 <= view.getUint32(4, true) + 8) {
      const uint24 = (offset: number) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)
      if (chunk === 'VP8X' && length === 10) {
        return [1 + uint24(24), 1 + uint24(27)]
      }
      if (chunk === 'VP8L' && length >= 5 && bytes[20] === 0x2f) {
        const bits = view.getUint32(21, true)
        return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)]
      }
      if (chunk === 'VP8 ' && length >= 10 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
        return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff]
      }
    }
  }
  throw new Error('This photograph could not be opened. Choose another file.')
}
