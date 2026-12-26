// Express 5 also forwards rejected promises; this wrapper supports reusable handlers.
export const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve().then(() => handler(req, res, next)).catch(next)
