import { ImageOff } from 'lucide-react'
import { useState } from 'react'
import { useImageSource } from '../hooks/useImageSource'

interface PhotoImageProps {
  image: string | Blob
  alt: string
  eager?: boolean
}

export function PhotoImage({ image, alt, eager }: PhotoImageProps) {
  const source = useImageSource(image)
  const [failed, setFailed] = useState<string>()
  if (!source) return <div className="photo-placeholder" aria-hidden="true" />
  if (failed === source) {
    return <div className="photo-placeholder" role="img" aria-label={`${alt}. Image unavailable.`}><ImageOff size={28} aria-hidden="true" /></div>
  }
  return <img src={source} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(source)} />
}
