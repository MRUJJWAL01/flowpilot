import { ROUTES } from '../constants/routes.js'

const unsafeCharacters = (value) => /[\\\s]/.test(value) ||
  [...value].some((character) => character.codePointAt(0) < 32 || character.codePointAt(0) === 127)
export function safeRedirect(value, fallback = ROUTES.dashboard) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') ||
      unsafeCharacters(value) || value.includes('#')) return fallback
  try {
    const decoded = decodeURIComponent(value)
    if (decoded.startsWith('//') || unsafeCharacters(decoded)) return fallback
    const url = new URL(value, 'https://flowpilot.invalid')
    if (url.origin !== 'https://flowpilot.invalid' || ![ROUTES.dashboard, ROUTES.settings, ROUTES.billing].includes(url.pathname)) return fallback
    return url.pathname + url.search
  } catch { return fallback }
}
