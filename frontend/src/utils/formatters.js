export function initials(name = '') {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const grapheme = (word) => typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word)][0]?.segment
    : [...word][0]
  return (words.length > 1 ? grapheme(words[0]) + grapheme(words.at(-1)) : grapheme(words[0] || '') || '').toLocaleUpperCase()
}
export function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(date)
}

export function formatDateTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '-' : new Intl.DateTimeFormat(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
  }).format(date)
}
