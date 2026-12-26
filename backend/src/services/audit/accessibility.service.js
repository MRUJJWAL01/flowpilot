import { cleanText } from './checks.service.js'

export function analyzeAccessibility($, metrics, record) {
  const idNames = new Map()
  $('[id]').each((_, node) => { idNames.set($(node).attr('id'), cleanText($(node).text())) })
  const labels = new Map()
  $('label[for]').each((_, node) => { if (cleanText($(node).text())) labels.set($(node).attr('for'), true) })
  const named = (node) => {
    const element = $(node)
    return Boolean(cleanText(element.attr('aria-label')) || (element.attr('aria-labelledby') || '').split(/\s+/).slice(0, 10).some((id) => idNames.get(id)))
  }
  const headings = $('h1,h2,h3,h4,h5,h6').toArray().map((node) => Number(node.tagName.slice(1)))
  let headingIssues = headings.length && headings[0] !== 1 ? 1 : 0
  for (let index = 1; index < headings.length; index++) if (headings[index] > headings[index - 1] + 1) headingIssues++
  const missingAltCount = $('img').filter((_, node) => $(node).attr('alt') === undefined).length
  const emptyLinkCount = $('a[href]').filter((_, node) => {
    const element = $(node)
    if (element.attr('aria-hidden') === 'true' || element.attr('hidden') !== undefined) return false
    return !named(node) && !cleanText(element.text()) && !element.find('img[alt]').toArray().some((image) => cleanText($(image).attr('alt')))
  }).length
  const unlabeledControlCount = $('input,select,textarea').filter((_, node) => {
    const element = $(node)
    if (['hidden', 'submit', 'reset', 'button'].includes((element.attr('type') || '').toLowerCase()) ||
        element.attr('hidden') !== undefined || element.attr('aria-hidden') === 'true') return false
    return !named(node) && !labels.has(element.attr('id')) && !cleanText(element.parents('label').first().text()) &&
      !cleanText(element.attr('title')) && !((element.attr('type') || '').toLowerCase() === 'image' && cleanText(element.attr('alt')))
  }).length
  Object.assign(metrics, { language: cleanText($('html').attr('lang'), 100), headingCount: headings.length,
    headingIssues, missingAltCount, emptyLinkCount, unlabeledControlCount })
  record('IMAGE_ALT', 'ACCESSIBILITY', missingAltCount === 0, 'Image alternative text attributes',
    missingAltCount + ' images lack an alt attribute', 'Provide useful alternative text or an empty alt attribute for decorative images.')
  record('DOCUMENT_LANGUAGE', 'ACCESSIBILITY', Boolean(metrics.language), 'Document language declared',
    metrics.language || 'Missing lang attribute', 'Declare the document language on the html element.')
  record('HEADING_STRUCTURE', 'ACCESSIBILITY', headings.length > 0 && headingIssues === 0,
    'Heading hierarchy', headingIssues + ' hierarchy issues across ' + headings.length + ' headings',
    'Use descriptive headings in a logical hierarchy without unnecessary level jumps.', 'LOW')
  record('LINK_NAME', 'ACCESSIBILITY', emptyLinkCount === 0, 'Detectable link names',
    emptyLinkCount + ' links lack a detectable name', 'Give links meaningful text or an accessible name.')
  record('CONTROL_LABEL', 'ACCESSIBILITY', unlabeledControlCount === 0, 'Detectable form-control labels',
    unlabeledControlCount + ' controls lack detectable labels', 'Associate controls with visible labels or an appropriate accessible name.')
}
