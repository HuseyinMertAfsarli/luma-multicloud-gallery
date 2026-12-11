import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageTitle } from '../components/PageTitle'

export function NotFoundPage({ photo = false }: { photo?: boolean }) {
  return (
    <section className="shell page-content not-found">
      <PageTitle label="Luma gallery" title={photo ? 'Photograph unavailable' : 'This page is out of frame.'}>
        {photo ? 'This photograph may have been removed from the gallery.' : 'We couldn’t find the page you were looking for.'}
      </PageTitle>
      <Link to="/explore" className="button button-primary">Back to Explore <ArrowRight size={18} aria-hidden="true" /></Link>
    </section>
  )
}
