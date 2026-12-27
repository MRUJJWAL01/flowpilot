const assets = /\.(?:pdf|zip|gz|rar|7z|jpg|jpeg|png|gif|webp|avif|svg|ico|css|js|mjs|map|woff2?|ttf|eot|mp[34]|mov|avi|webm|wav|ogg|xml|json|txt)$/i
const sensitive = /(?:^|\/)(?:logout|signout|sign-out|login|signin|sign-in|wp-admin|admin|delete|remove|unsubscribe|payment|payments|checkout|cart)(?:\/|$)/i
export function normalizeInternalUrl(value, base, origin = new URL(base).origin) {
  if (typeof value !== 'string' || !value.trim() || value.trim().startsWith('#') || value.length > 4096) return null
  try {
    const url = new URL(value, base)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
        url.origin !== origin || url.search || assets.test(decodeURIComponent(url.pathname)) || sensitive.test(decodeURIComponent(url.pathname))) return null
    if ([...url.searchParams.keys()].some((key) => /^(?:token|password|secret|authorization|api[_-]?key|session)$/i.test(key))) return null
    url.hash = ''
    return url.href
  } catch { return null }
}
