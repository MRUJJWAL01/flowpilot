import { authConfig } from '../../config/auth.js'
import { logs } from '../../config/logger.js'
import { ApiError } from '../../utils/ApiError.js'

export const consoleEmailProvider = {
  async sendEmail({ to, subject, text }) {
    if (!authConfig.allowConsoleResetLinks) {
      logs.error('Console email output is disabled; no message was delivered')
      throw new ApiError(503, 'Email delivery is not configured', 'EMAIL_DELIVERY_UNAVAILABLE')
    }
    // Explicitly opted-in development output, separate from structured application logging.
    process.stdout.write('[FlowPilot development email; not delivered]\nTo: ' + to + '\nSubject: ' + subject + '\n' + text + '\n')
    logs.info('Development email printed to the explicitly enabled console transport')
  },
}
