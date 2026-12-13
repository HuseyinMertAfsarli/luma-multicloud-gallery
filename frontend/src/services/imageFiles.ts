import { readImageDimensions } from './imageDimensions'

export const maxPhotoBytes = 5 * 1024 * 1024
export const maxPhotosPerUser = 20
const maxImageDimension = 8192
const maxImagePixels = 24_000_000

export interface PreparedPhoto {
  name: string
  contentType: string
  size: number
  display: Blob
  thumbnail: Blob
  original?: File
}

const imageTypes = ['image/jpeg', 'image/png', 'image/webp'] as const
export const imageAccept = [...imageTypes, '.jpg', '.jpeg', '.png', '.webp'].join(',')

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.slice(start, end))

function getSignature(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  const png = [137, 80, 78, 71, 13, 10, 26, 10]
  if (png.every((byte, index) => byte === bytes[index])) return 'image/png'
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp'
  return undefined
}

const typeError = 'Choose a JPEG, PNG, or WebP photograph.'

export function checkFileLimits(contentType: string, size: number) {
  if (!imageTypes.some((type) => type === contentType)) throw new Error(typeError)
  if (size > maxPhotoBytes) throw new Error('Choose a photograph that is 5 MiB or smaller.')
  if (size === 0) throw new Error('This file is empty. Choose another photograph.')
}

function checkDimensions(width: number, height: number) {
  if (width < 1 || height < 1) throw new Error('The image dimensions are invalid.')
  if (width > maxImageDimension || height > maxImageDimension) {
    throw new Error('Each image dimension must be 8,192 pixels or smaller.')
  }
  if (width * height > maxImagePixels) throw new Error('Choose an image with 24 million pixels or fewer.')
}

export async function preparePhoto(file: File, keepOriginal = false): Promise<PreparedPhoto> {
  const contentType = file.type || {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  }[file.name.split('.').pop()?.toLowerCase() ?? ''] || ''
  checkFileLimits(contentType, file.size)
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (getSignature(bytes) !== contentType) {
    throw new Error('The file contents do not match its image type. Choose another photograph.')
  }
  checkDimensions(...readImageDimensions(bytes, contentType))
  let image: ImageBitmap
  try {
    image = await createImageBitmap(file)
  } catch {
    throw new Error('This photograph could not be opened. Choose another file.')
  }
  try {
    checkDimensions(image.width, image.height)
    const display = await renderDerivative(image, 2048)
    const thumbnail = keepOriginal ? display : await renderDerivative(image, 900)
    return { name: file.name, size: file.size, contentType, display, thumbnail, original: keepOriginal ? file : undefined }
  } finally {
    image.close()
  }
}

async function renderDerivative(image: ImageBitmap, maxEdge: number): Promise<Blob> {
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser could not process the photograph.')
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  try {
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob && blob.size <= maxPhotoBytes) resolve(blob)
        else reject(new Error('The browser could not create a display image within the storage limit.'))
      }, 'image/webp', 0.86)
    })
  } finally {
    canvas.width = canvas.height = 0
  }
}
