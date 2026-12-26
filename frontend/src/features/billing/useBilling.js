import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../hooks/useAuth.js'
import { billingApi } from './billing.api.js'

export const billingKeys = { subscription: (userId) => ['billing', 'subscription', userId], plans: ['billing', 'plans'] }
export function useSubscription() {
  const { user } = useAuth()
  return useQuery({ queryKey: billingKeys.subscription(user.id), queryFn: ({ signal }) => billingApi.subscription(signal),
    refetchOnWindowFocus: true })
}
export function usePlans() {
  return useQuery({ queryKey: billingKeys.plans, queryFn: ({ signal }) => billingApi.plans(signal) })
}
