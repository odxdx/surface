export type Level = 'pass' | 'warn' | 'fail' | 'info'

export type Check = {
  id: string
  group: 'Search' | 'Social preview' | 'Structure' | 'Security headers' | 'Performance'
  label: string
  level: Level
  detail: string
}

export type Report = {
  requestedUrl: string
  finalUrl: string
  status: number
  redirects: { url: string; status: number }[]
  timeMs: number
  bytes: number
  contentType: string
  meta: {
    title: string | null
    description: string | null
    canonical: string | null
    lang: string | null
    viewport: string | null
    robots: string | null
    favicon: string | null
    ogTitle: string | null
    ogDescription: string | null
    ogImage: string | null
    ogSiteName: string | null
    twitterCard: string | null
  }
  headings: { level: number; text: string }[]
  images: { total: number; missingAlt: number }
  links: { internal: number; external: number }
  headers: Record<string, string>
  checks: Check[]
  score: number
  checkedAt: string
}

export type ApiError = { error: string; code: string }
