import { Aperture } from 'lucide-react'
import { Link } from 'react-router-dom'

export function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Luma home">
      <Aperture size={27} strokeWidth={1.65} aria-hidden="true" />
      <span>Luma</span>
    </Link>
  )
}
