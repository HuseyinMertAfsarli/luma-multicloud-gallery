import { ArrowDown, ArrowRight, ArrowUpRight, Camera, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PhotoGrid } from '../components/PhotoGrid'
import { ErrorState, LoadingState } from '../components/States'
import { featuredIds, featuredStory } from '../data/samplePhotos'
import { useGallery } from '../hooks/useGallery'

export function LandingPage() {
  const { photoList, loading, error, reload } = useGallery()
  const featured = featuredIds.flatMap((id) => photoList.filter((photo) => photo.id === id))

  return (
    <>
      <section className="hero shell" aria-labelledby="landing-title">
        <div className="hero-text">
          <p className="eyebrow"><span /> A photography community</p>
          <h1 id="landing-title">Every moment<br /><em>has a story.</em></h1>
          <p className="hero-description">Discover photographs worth lingering over. Share the way you see the world and keep the images that stay with you.</p>
          <Link className="button button-primary hero-button" to="/explore">Explore photography <ArrowRight size={19} aria-hidden="true" /></Link>
          <a className="featured-jump" href="#featured"><ArrowDown size={15} aria-hidden="true" /> Featured collection</a>
        </div>
        <figure className="hero-figure">
          <Link className="hero-photo" to={`/photos/${featuredStory.id}`} state={{ from: '/' }} aria-label={`View ${featuredStory.title}`}>
            <img src={featuredStory.image} alt={featuredStory.alt} fetchPriority="high" />
            <span className="hero-image-label"><Camera size={15} aria-hidden="true" /> Featured photograph</span>
            <span className="hero-image-arrow" aria-hidden="true"><ArrowUpRight size={22} strokeWidth={1.65} /></span>
          </Link>
          <figcaption>
            <div><strong>{featuredStory.title}</strong><span className="caption-divider">/</span><span>{featuredStory.photographer}</span></div>
            <span className="photo-location"><MapPin size={14} aria-hidden="true" />{featuredStory.location}</span>
          </figcaption>
        </figure>
      </section>
      <section className="featured-section shell" id="featured" aria-labelledby="featured-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow"><span /> The featured collection</p>
            <h2 id="featured-title">Through the lens</h2>
          </div>
          <Link className="text-link section-link" to="/explore">View all photographs <ArrowUpRight size={17} aria-hidden="true" /></Link>
        </div>
        {loading && <LoadingState />}
        {error && <ErrorState message={error} onRetry={reload} />}
        {!loading && !error && <PhotoGrid photos={featured} featured headingLevel={3} />}
      </section>
    </>
  )
}
