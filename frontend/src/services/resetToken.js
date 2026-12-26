let captured = null

export function captureResetToken() {
  if (window.location.hash) {
    const params = new URLSearchParams(window.location.hash.slice(1))
    const tokens = params.getAll('token')
    captured = tokens.length === 1 && /^[a-f0-9]{64}$/.test(tokens[0]) ? tokens[0] : null
    window.history.replaceState(window.history.state, '', window.location.pathname)
  }
  return captured
}
export function clearResetToken() { captured = null }
