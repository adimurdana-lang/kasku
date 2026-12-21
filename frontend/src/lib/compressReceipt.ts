const MAX_DIMENSION = 1600
const COMPRESS_THRESHOLD_BYTES = 1.3 * 1024 * 1024
const JPEG_QUALITY = 0.82
const DIRECT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp'])

/**
 * Compresses large mobile camera receipt photos down to <=1600px JPEG
 * so uploads stay fast and comfortably under the 4.5 MB server/Vercel cap.
 */
export async function prepareReceiptFile(file: File): Promise<File> {
  if (file.size <= COMPRESS_THRESHOLD_BYTES && DIRECT_MIMES.has(file.type)) {
    return file
  }
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    return file
  }
  try {
    const bitmap = await createImageBitmap(file)
    const longest = Math.max(bitmap.width, bitmap.height)
    const scale = longest > MAX_DIMENSION ? MAX_DIMENSION / longest : 1
    const targetW = Math.max(1, Math.round(bitmap.width * scale))
    const targetH = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close?.()
      return file
    }
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, targetW, targetH)
    ctx.drawImage(bitmap, 0, 0, targetW, targetH)
    bitmap.close?.()

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', JPEG_QUALITY),
    )
    if (!blob || blob.size === 0) return file
    const cleanName = (file.name || 'receipt').replace(/\.[^.]+$/, '') + '.jpg'
    return new File([blob], cleanName, { type: 'image/jpeg', lastModified: Date.now() })
  } catch {
    return file
  }
}
