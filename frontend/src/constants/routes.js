export const ROUTES = Object.freeze({
  home: '/', login: '/login', register: '/register', forgotPassword: '/forgot-password',
  resetPassword: '/reset-password', dashboard: '/dashboard', settings: '/settings', billing: '/billing',
  websites: '/websites', websiteDetails: '/websites/:websiteId', admin: '/admin', adminUsers: '/admin/users', auditReport: '/websites/:websiteId/audits/:auditId',
  forbidden: '/403', notFound: '/404',
})

export const auditReportPath = (websiteId, auditId) => '/websites/' + websiteId + '/audits/' + auditId
