import { ImagePlus, X } from 'lucide-react'
import { useState } from 'react'
import type { DragEvent } from 'react'
import { imageAccept } from '../services/imageFiles'
import type { PreparedPhoto } from '../services/imageFiles'
import { PhotoImage } from './PhotoImage'

interface FileDropProps {
  file: PreparedPhoto | null
  error?: string
  checking: boolean
  busy: boolean
  onPick(files: FileList): void
  onClear(): void
}

export function FileDrop({ file, error, checking, busy, onPick, onClear }: FileDropProps) {
  const [dragging, setDragging] = useState(false)

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    if (!busy && !checking && event.dataTransfer.files.length) onPick(event.dataTransfer.files)
  }

  return (
    <div>
      <h2 className="form-section-title">Photograph</h2>
      <div className={`file-drop${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          if (!busy && !checking) setDragging(true)
        }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
        onDrop={drop}>
        {file ? (
          <>
            <div className="upload-preview"><PhotoImage image={file.display} alt="Selected photograph preview" eager /></div>
            <div className="file-caption">
              <span>{file.name}</span>
              <button className="icon-button" type="button" aria-label="Remove selected photograph" disabled={busy} onClick={onClear}><X size={19} aria-hidden="true" /></button>
            </div>
          </>
        ) : (
          <div className="drop-instructions">
            <div className="drop-icon"><ImagePlus size={29} strokeWidth={1.5} aria-hidden="true" /></div>
            <strong role="status">{checking ? 'Validating and preparing a display copy…' : 'Drag and drop a photograph'}</strong>
            <p id="file-rules">JPEG, PNG or WebP · Up to 5 MiB</p>
          </div>
        )}
        <div className="file-picker">
          <label htmlFor="photo-file" className="button button-outline">{file ? 'Choose a different file' : 'Browse files'}</label>
          <input id="photo-file" className="sr-only" type="file" accept={imageAccept} disabled={busy || checking}
            aria-invalid={Boolean(error)} aria-describedby={error ? 'file-error' : file ? undefined : 'file-rules'}
            onChange={(event) => {
              if (event.target.files?.length) onPick(event.target.files)
              event.target.value = ''
            }} />
        </div>
      </div>
      {error && <p className="field-error" id="file-error" role="alert">{error}</p>}
    </div>
  )
}
