import { consoleEmailProvider } from './consoleEmail.provider.js'

export const emailProvider = {
  sendEmail: (message) => consoleEmailProvider.sendEmail(message),
  sendPasswordResetEmail: ({ to, resetUrl }) => consoleEmailProvider.sendEmail({
    to, subject: 'Reset your FlowPilot password', text: 'Reset your password using this link: ' + resetUrl,
  }),
}
