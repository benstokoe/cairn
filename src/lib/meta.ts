type HeadEntry = { title: string } | { name: string; content: string } | { property: string; content: string }

function publicBase(): string {
  const runtime = typeof process !== 'undefined' ? process.env?.CAIRN_PUBLIC_URL?.trim() : undefined
  const configured = runtime || (import.meta.env.VITE_CAIRN_PUBLIC_URL as string | undefined)?.trim()
  return (configured || 'http://127.0.0.1:5173').replace(/\/$/, '')
}

export function shareMeta(title: string, description: string, image = 'today.png'): HeadEntry[] {
  const fullTitle = `Cairn — ${title}`
  const imageUrl = image.startsWith('/') ? `${publicBase()}${image}` : `${publicBase()}/share/${image}`
  return [
    { title: fullTitle },
    { name: 'description', content: description },
    { property: 'og:title', content: fullTitle },
    { property: 'og:description', content: description },
    { property: 'og:image', content: imageUrl },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: fullTitle },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: imageUrl },
  ]
}
