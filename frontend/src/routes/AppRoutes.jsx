import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout.jsx'
import LoadingSpinner from '../components/ui/LoadingSpinner.jsx'

const HomePage = lazy(() => import('../pages/HomePage.jsx'))
const NotFoundPage = lazy(() => import('../pages/NotFoundPage.jsx'))

export default function AppRoutes() {
  return (
    <Suspense fallback={<main id="main" className="flex min-h-svh items-center justify-center"><LoadingSpinner label="Loading page" /></main>}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
