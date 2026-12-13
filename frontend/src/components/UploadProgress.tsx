import { CheckCircle2, LoaderCircle } from 'lucide-react'
import type { UploadStage } from '../types/gallery'

const stages: Record<UploadStage, { label: string; value: number }> = {
  authorizing: { label: 'Checking the photograph and local profile', value: 15 },
  saving: { label: 'Saving to your browser', value: 85 },
  processing: { label: 'Processing photograph', value: 90 },
  complete: { label: 'Saved to your local gallery', value: 100 },
}

const productionStages: typeof stages = {
  authorizing: { label: 'Requesting private upload', value: 15 },
  saving: { label: 'Uploading the photograph', value: 65 },
  processing: stages.processing,
  complete: { label: 'Photograph ready', value: 100 },
}

export function UploadProgress({ stage, production }: { stage?: UploadStage; production: boolean }) {
  const current = stage ? (production ? productionStages : stages)[stage] : undefined
  const Icon = stage === 'complete' ? CheckCircle2 : LoaderCircle
  return (
    <div className="upload-progress">
      <p role="status" className={current ? undefined : 'sr-only'}>{current && <>
        <Icon size={17} aria-hidden="true" /> {current.label}
      </>}</p>
      {current && <progress value={current.value} max="100" aria-label={production ? 'Upload progress' : 'Local upload progress'} />}
    </div>
  )
}
