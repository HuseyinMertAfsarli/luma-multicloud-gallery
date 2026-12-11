import { useEffect, useState } from 'react'

export function useImageSource(image?: string | Blob) {
  const [objectUrl, setObjectUrl] = useState<{ blob: Blob; url: string }>()
  useEffect(() => {
    if (!(image instanceof Blob)) return
    const url = URL.createObjectURL(image)
    setObjectUrl({ blob: image, url })
    return () => URL.revokeObjectURL(url)
  }, [image])

  if (typeof image === 'string') return image
  return objectUrl?.blob === image ? objectUrl?.url : undefined
}
