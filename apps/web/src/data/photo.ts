// Phone photos are often 3–8 MB. Before storing and uploading, shrink them to at most
// 1280 px on the longest side as JPEG (~150–300 kB): faster on a weak mobile connection.

const MAX_SIDE = 1280
const QUALITY = 0.8

export async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    // imageOrientation: 'from-image' keeps portrait photos upright.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
    return blob && blob.size < file.size ? blob : file
  } catch {
    // Formats the browser can't decode (e.g. some HEIC files): keep the original.
    return file
  }
}
