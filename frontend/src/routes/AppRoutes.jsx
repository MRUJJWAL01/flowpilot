import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import AppLayout from '../components/layout/AppLayout.jsx'
import LoadingScreen from '../components/common/LoadingScreen.jsx'
import ProtectedRoute from './ProtectedRoute.jsx'
import PublicOnlyRoute from './PublicOnlyRoute.jsx'
import RootRoute from './RootRoute.jsx'
import RoleRoute from './RoleRoute.jsx'
import { ROUTES } from '../constants/routes.js'

const LoginPage = lazy(() => import('../features/auth/pages/LoginPage.jsx'))
const RegisterPage = lazy(() => import('../features/auth/pages/RegisterPage.jsx'))
const ForgotPasswordPage = lazy(() => import('../features/auth/pages/ForgotPasswordPage.jsx'))
const ResetPasswordPage = lazy(() => import('../features/auth/pages/ResetPasswordPage.jsx'))
const DashboardPage = lazy(() => import('../features/dashboard/pages/DashboardPage.jsx'))
const SettingsPage = lazy(() => import('../features/settings/pages/SettingsPage.jsx'))
const BillingPage = lazy(() => import('../features/billing/pages/BillingPage.jsx'))
const AdminDashboardPage = lazy(() => import('../features/admin/pages/AdminDashboardPage.jsx'))
const AdminUsersPage = lazy(() => import('../features/admin/pages/AdminUsersPage.jsx'))
const WebsitesPage = lazy(() => import('../features/websites/pages/WebsitesPage.jsx'))
const WebsiteDetailsPage = lazy(() => import('../features/websites/pages/WebsiteDetailsPage.jsx'))
const AuditReportPage = lazy(() => import('../features/audit/pages/AuditReportPage.jsx'))
const NotFoundPage = lazy(() => import('../pages/NotFoundPage.jsx'))
const ForbiddenPage = lazy(() => import('../pages/ForbiddenPage.jsx'))

export default function AppRoutes() {
  return <Suspense fallback={<LoadingScreen label="Loading page" />}>
    <Routes>
      <Route path={ROUTES.home} element={<RootRoute />} />
      <Route element={<PublicOnlyRoute />}>
        <Route element={<AuthLayout />}>
          <Route path={ROUTES.login} element={<LoginPage />} />
          <Route path={ROUTES.register} element={<RegisterPage />} />
        </Route>
      </Route>
      <Route element={<AuthLayout />}>
        <Route path={ROUTES.forgotPassword} element={<ForgotPasswordPage />} />
        <Route path={ROUTES.resetPassword} element={<ResetPasswordPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path={ROUTES.dashboard} element={<DashboardPage />} />
          <Route path={ROUTES.settings} element={<SettingsPage />} />
          <Route path={ROUTES.billing} element={<BillingPage />} />
          <Route path={ROUTES.websites} element={<WebsitesPage />} />
          <Route path={ROUTES.websiteDetails} element={<WebsiteDetailsPage />} />
          <Route path={ROUTES.auditReport} element={<AuditReportPage />} />
          <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
            <Route path={ROUTES.admin} element={<AdminDashboardPage />} />
            <Route path={ROUTES.adminUsers} element={<AdminUsersPage />} />
          </Route>
        </Route>
      </Route>
      <Route path={ROUTES.forbidden} element={<ForbiddenPage />} />
      <Route path={ROUTES.notFound} element={<NotFoundPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  </Suspense>
}
