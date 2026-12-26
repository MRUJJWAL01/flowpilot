import { ApiError } from '../utils/ApiError.js'

export function validate(schemas) {
  return async (req, res, next) => {
    try {
      const validated = {}
      const errors = []
      for (const location of ['body', 'params', 'query']) {
        if (!schemas[location]) continue
        const result = await schemas[location].safeParseAsync(req[location])
        if (result.success) validated[location] = result.data
        else errors.push(...result.error.issues.map((issue) => ({
          field: [location, ...issue.path].join('.'), code: issue.code, message: issue.code === 'unrecognized_keys' ? 'Unexpected field' : issue.message,
        })))
      }
      if (errors.length) throw new ApiError(400, 'Request validation failed', 'VALIDATION_ERROR', errors)
      // Express 5 query is a getter. Consumers use req.validated.
      req.validated = validated
      next()
    } catch (error) {
      next(error)
    }
  }
}
