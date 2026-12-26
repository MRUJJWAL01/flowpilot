import { cleanText } from './checks.service.js'

export function analyzeSeo($, metrics, record, page) {
  const meta = (name) => $('meta').filter((_, node) => ($(node).attr('name') || '').toLowerCase() === name).first().attr('content') || ''
  const title = cleanText($('title').first().text(), 2000)
  const description = cleanText(meta('description'), Number.MAX_SAFE_INTEGER)
  const canonical = $('link').filter((_, node) => ($(node).attr('rel') || '').toLowerCase().split(/\s+/).includes('canonical'))
  let canonicalUrl = ''
  try {
    const href = canonical.first().attr('href')
    if (!href?.trim()) throw new Error('Missing canonical URL')
    const parsed = new URL(href, page.url)
    if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) canonicalUrl = parsed.href.slice(0, 4096)
  } catch { /* Invalid canonical markup is reported as a check. */ }
  Object.assign(metrics, { title: title.slice(0, 2000), titleLength: title.length, description: description.slice(0, 4000), descriptionLength: description.length,
    h1Count: $('h1').length, canonicalUrl, robotsDirectives: cleanText(meta('robots') + ' ' + (page.headers?.['x-robots-tag'] || ''), 1000) })
  record('HTTP_STATUS', 'SEO', metrics.httpStatus === undefined ? null : metrics.httpStatus >= 200 && metrics.httpStatus < 300,
    'Successful HTTP response', metrics.httpStatus ?? 'Unavailable', 'Return a successful response for pages intended to be accessible.', 'HIGH')
  record('TITLE_PRESENT', 'SEO', Boolean(title), 'Page title present', title || 'No title found', 'Add a descriptive page-specific title.', 'HIGH')
  record('TITLE_LENGTH', 'SEO', title ? title.length >= 30 && title.length <= 60 : null,
    'Title length within review range', title.length + ' characters', 'Review the title for clarity; 30–60 characters is a heuristic, not a ranking requirement.', 'LOW')
  record('DESCRIPTION_PRESENT', 'SEO', Boolean(description), 'Meta description present', description || 'No description found', 'Add a concise description of this page.')
  record('DESCRIPTION_LENGTH', 'SEO', description ? description.length >= 70 && description.length <= 160 : null,
    'Description length within review range', description.length + ' characters', 'Review the description for clarity; 70–160 characters is a heuristic.', 'LOW')
  record('H1_PRESENT', 'SEO', metrics.h1Count > 0, 'Main heading present', metrics.h1Count + ' H1 elements', 'Provide a descriptive main heading.')
  record('H1_COUNT', 'SEO', metrics.h1Count === 1, 'Single main heading', metrics.h1Count + ' H1 elements', 'Review multiple main headings for a clear document structure.', 'LOW')
  record('CANONICAL', 'SEO', canonical.length === 1 && Boolean(canonicalUrl), 'Valid canonical declaration',
    canonicalUrl || canonical.length + ' canonical declarations', 'Review or add one canonical URL when the page should have a canonical version.', 'LOW')
  record('INDEX_DIRECTIVE', 'SEO', !/\b(?:noindex|none)\b/i.test(metrics.robotsDirectives),
    'Indexing directive review', metrics.robotsDirectives || 'No restrictive meta robots directive',
    'Confirm that excluding this page from indexing is intentional.', 'LOW')
}
