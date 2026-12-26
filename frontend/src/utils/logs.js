// Only explicitly allowed metadata reaches the console. Never log errors or requests wholesale.
function metadata(details = {}) {
  return Object.fromEntries(['status', 'code', 'requestId'].filter((key) => details[key] !== undefined)
    .map((key) => [key, details[key]]))
}

export const logs = {
  info: (event, details) => {
    if (import.meta.env.DEV) console.info('[FlowPilot]', event, metadata(details))
  },
  error: (event, details) => console.error('[FlowPilot]', event, metadata(details)),
}
