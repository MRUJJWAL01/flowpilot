export const planName = (code) => ({ FREE: 'Free', PRO: 'Pro', BUSINESS: 'Business' })[code] || code
export const formatPrice = (amountPaisa, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amountPaisa / 100)
export const formatInterval = (minutes) => minutes % 60 === 0
  ? (minutes / 60) + (minutes === 60 ? ' hour' : ' hours') : minutes + ' minutes'
