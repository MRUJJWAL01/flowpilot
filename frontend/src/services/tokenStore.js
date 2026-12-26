let accessToken = null

export const getAccessToken = () => accessToken
export function setAccessToken(token) {
  if (typeof token !== 'string' || !token) throw new Error('Invalid access credential')
  accessToken = token
}
export function clearAccessToken() { accessToken = null }
