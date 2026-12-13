export const categories = ['Nature', 'Travel', 'Street', 'Architecture', 'Animals', 'Portrait', 'Other'] as const

export type Category = (typeof categories)[number]
export type PhotoSort = 'latest' | 'most-liked'

export interface User {
  id: string
  displayName: string
  bio: string
  createdAt: string
}

export interface PhotoCredit {
  source: string
  license: string
  licenseUrl: string
}

export interface Photo {
  id: string
  userId: string
  photographer: string
  title: string
  description: string
  alt: string
  category: Category
  image: string | Blob
  thumbnail?: string | Blob
  displayDerivative?: true
  likeCount: number
  liked: boolean
  status: 'pending' | 'processing' | 'ready' | 'failed' | 'expired'
  createdAt: string
  credit?: PhotoCredit
}

export interface PhotoDraft {
  title: string
  description: string
  alt: string
  category: Category
}

export interface PhotoQuery {
  text?: string
  category?: Category
  sort?: PhotoSort
}

export type UploadStage = 'authorizing' | 'saving' | 'processing' | 'complete'
