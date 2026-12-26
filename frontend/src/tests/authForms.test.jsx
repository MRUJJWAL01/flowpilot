import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LoginForm from '../features/auth/components/LoginForm.jsx'
import RegisterForm from '../features/auth/components/RegisterForm.jsx'
import ForgotPasswordForm from '../features/auth/components/ForgotPasswordForm.jsx'
import ResetPasswordForm from '../features/auth/components/ResetPasswordForm.jsx'
import { authApi } from '../features/auth/auth.api.js'
import { ApiClientError } from '../api/apiErrors.js'
import { renderAuth, authValue, testPassword, deferred } from './helpers.jsx'

vi.mock('../features/auth/auth.api.js', () => ({ authApi: { forgotPassword: vi.fn() } }))
beforeEach(() => { authApi.forgotPassword.mockReset() })
async function fillLogin(user) {
  await user.type(screen.getByLabelText('Email', { exact: true }), 'user@example.test')
  await user.type(screen.getByLabelText('Password', { exact: true }), testPassword)
}
async function fillRegistration(user, password = testPassword, confirm = password) {
  await user.type(screen.getByLabelText('Full name'), 'Test User')
  await user.type(screen.getByLabelText('Email address'), 'user@example.test')
  await user.type(screen.getByLabelText('Password', { exact: true }), password)
  await user.type(screen.getByLabelText('Confirm password', { exact: true }), confirm)
}

describe('login interaction', () => {
  it('validates required fields before sending a request', async () => {
    const { auth } = renderAuth(<LoginForm />)
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Enter a valid email address.')).toBeVisible()
    expect(screen.getByText('Enter your password.')).toBeVisible()
    expect(auth.login).not.toHaveBeenCalled()
  })
  it('rejects invalid email and preserves the entered value', async () => {
    const user = userEvent.setup()
    const { auth } = renderAuth(<LoginForm />)
    await user.type(screen.getByLabelText('Email', { exact: true }), 'invalid')
    await user.type(screen.getByLabelText('Password', { exact: true }), testPassword)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Enter a valid email address.')).toBeVisible()
    expect(screen.getByLabelText('Email', { exact: true })).toHaveValue('invalid')
    expect(auth.login).not.toHaveBeenCalled()
  })
  it('signs in and returns to a safe originally requested page', async () => {
    const user = userEvent.setup()
    const { auth } = renderAuth(<LoginForm />, { entry: { pathname: '/login', state: { from: '/settings' } } })
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Settings destination')).toBeVisible()
    expect(auth.login).toHaveBeenCalledWith({ email: 'user@example.test', password: testPassword })
  })
  it.each(['Incorrect email or password.', 'Your account is disabled.', 'Unable to connect. Please try again.'])('shows %s without automatic retry or clearing email', async (message) => {
    const user = userEvent.setup()
    const auth = authValue({ login: vi.fn().mockRejectedValue(new ApiClientError(message)) })
    renderAuth(<LoginForm />, { auth })
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('Email', { exact: true })).toHaveValue('user@example.test')
    expect(auth.login).toHaveBeenCalledOnce()
  })
  it('prevents duplicate pending submissions, including programmatic submit events', async () => {
    const user = userEvent.setup()
    const pending = deferred()
    const auth = authValue({ login: vi.fn().mockReturnValue(pending.promise) })
    renderAuth(<LoginForm />, { auth })
    await fillLogin(user)
    const button = screen.getByRole('button', { name: 'Sign in' })
    fireEvent.submit(button.closest('form'))
    fireEvent.submit(button.closest('form'))
    await waitFor(() => expect(button).toBeDisabled())
    expect(auth.login).toHaveBeenCalledOnce()
    pending.resolve()
    expect(await screen.findByText('Dashboard destination')).toBeVisible()
  })
  it('shows and hides a password without changing its value', async () => {
    const user = userEvent.setup()
    renderAuth(<LoginForm />)
    const input = screen.getByLabelText('Password', { exact: true })
    await user.type(input, testPassword)
    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(input).toHaveAttribute('type', 'text')
    expect(input).toHaveValue(testPassword)
    await user.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveValue(testPassword)
  })
})

describe('registration interaction', () => {
  it('validates all required fields', async () => {
    const { auth } = renderAuth(<RegisterForm />, { entry: '/register' })
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Enter at least 2 characters.')).toBeVisible()
    expect(screen.getByText('Use at least 10 characters.')).toBeVisible()
    expect(auth.register).not.toHaveBeenCalled()
  })
  it.each([
    ['short', 'short', 'Use at least 10 characters.'],
    ['é'.repeat(37), 'é'.repeat(37), 'Use at most 72 UTF-8 bytes.'],
    [testPassword, 'different-password', 'Passwords do not match.'],
  ])('rejects an invalid registration password', async (password, confirm, message) => {
    const user = userEvent.setup()
    const { auth } = renderAuth(<RegisterForm />, { entry: '/register' })
    await fillRegistration(user, password, confirm)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText(message)).toBeVisible()
    expect(auth.register).not.toHaveBeenCalled()
  })
  it('maps duplicate email to its field', async () => {
    const user = userEvent.setup()
    const auth = authValue({ register: vi.fn().mockRejectedValue(new ApiClientError('An account already exists with this email.', { code: 'EMAIL_ALREADY_REGISTERED', status: 409 })) })
    renderAuth(<RegisterForm />, { entry: '/register', auth })
    await fillRegistration(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('An account already exists with this email.')).toBeVisible()
    expect(screen.getByLabelText('Email address')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Email address')).toHaveFocus()
  })
  it('sends only supported fields and redirects after registration', async () => {
    const user = userEvent.setup()
    const { auth } = renderAuth(<RegisterForm />, { entry: '/register' })
    await fillRegistration(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Dashboard destination')).toBeVisible()
    expect(auth.register).toHaveBeenCalledWith({ name: 'Test User', email: 'user@example.test', password: testPassword })
    expect(auth.register.mock.calls[0][0]).not.toHaveProperty('confirmPassword')
  })
  it('keeps partial registration failures visible rather than reporting success', async () => {
    const user = userEvent.setup()
    const auth = authValue({ register: vi.fn().mockRejectedValue(new ApiClientError('Your account was created. Sign in to continue.', { code: 'REGISTRATION_SESSION_FAILED', status: 503 })) })
    renderAuth(<RegisterForm />, { entry: '/register', auth })
    await fillRegistration(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your account was created. Sign in to continue.')
    expect(screen.queryByText('Dashboard destination')).not.toBeInTheDocument()
    expect(auth.register).toHaveBeenCalledOnce()
  })
})

describe('password recovery interaction', () => {
  it('validates email and displays only a generic recovery result', async () => {
    const user = userEvent.setup()
    authApi.forgotPassword.mockResolvedValue()
    renderAuth(<ForgotPasswordForm />, { entry: '/forgot-password' })
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByText('Enter a valid email address.')).toBeVisible()
    expect(authApi.forgotPassword).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Email address'), 'user@example.test')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('status')).toHaveTextContent('If an account exists for this email')
    expect(authApi.forgotPassword).toHaveBeenCalledOnce()
  })
  it('allows explicit retry after a network failure without losing email', async () => {
    const user = userEvent.setup()
    authApi.forgotPassword.mockRejectedValueOnce(new ApiClientError('Unable to connect. Please try again.')).mockResolvedValueOnce()
    renderAuth(<ForgotPasswordForm />, { entry: '/forgot-password' })
    await user.type(screen.getByLabelText('Email address'), 'user@example.test')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to connect')
    expect(screen.getByLabelText('Email address')).toHaveValue('user@example.test')
    expect(authApi.forgotPassword).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('status')).toHaveTextContent('If an account exists')
    expect(authApi.forgotPassword).toHaveBeenCalledTimes(2)
  })
  it('respects a rate-limit response without automatic resending', async () => {
    const user = userEvent.setup()
    authApi.forgotPassword.mockRejectedValue(new ApiClientError('Too many requests. Please try again later.', { code: 'RATE_LIMIT_EXCEEDED', status: 429, retryAfter: 60 }))
    renderAuth(<ForgotPasswordForm />, { entry: '/forgot-password' })
    await user.type(screen.getByLabelText('Email address'), 'user@example.test')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests')
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeDisabled()
    expect(authApi.forgotPassword).toHaveBeenCalledOnce()
  })
  it('rejects a missing reset token and offers a new link', () => {
    renderAuth(<ResetPasswordForm />, { entry: '/reset-password' })
    expect(screen.getByRole('alert')).toHaveTextContent('invalid or has expired')
    expect(screen.getByRole('link', { name: 'Request a new reset link' })).toBeVisible()
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
  })
  it('captures a fragment safely through StrictMode, scrubs history and never persists it', async () => {
    const user = userEvent.setup()
    const token = 'b'.repeat(64)
    window.history.replaceState({}, '', '/reset-password#token=' + token)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const auth = authValue()
    renderAuth(<StrictMode><ResetPasswordForm /></StrictMode>, { entry: '/reset-password', auth })
    expect(window.location.hash).toBe('')
    await user.type(screen.getByLabelText('New password', { exact: true }), testPassword)
    await user.type(screen.getByLabelText('Confirm password', { exact: true }), testPassword)
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(await screen.findByText('Sign-in destination')).toBeVisible()
    expect(auth.resetPassword).toHaveBeenCalledWith({ token, password: testPassword })
    expect(setItem).not.toHaveBeenCalled()
    expect(document.body.textContent).not.toContain(token)
  })
  it('rejects mismatched reset passwords before making a request', async () => {
    const user = userEvent.setup()
    window.history.replaceState({}, '', '/reset-password#token=' + 'c'.repeat(64))
    const { auth } = renderAuth(<ResetPasswordForm />, { entry: '/reset-password' })
    await user.type(screen.getByLabelText('New password', { exact: true }), testPassword)
    await user.type(screen.getByLabelText('Confirm password', { exact: true }), 'different-password')
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(await screen.findByText('Passwords do not match.')).toBeVisible()
    expect(auth.resetPassword).not.toHaveBeenCalled()
  })
  it('accepts a new legitimate fragment opened in the same recovery tab', async () => {
    renderAuth(<ResetPasswordForm />, { entry: '/reset-password' })
    expect(screen.getByRole('alert')).toHaveTextContent('invalid or has expired')
    window.location.hash = 'token=' + 'f'.repeat(64)
    expect(await screen.findByLabelText('New password', { exact: true })).toBeVisible()
    expect(window.location.hash).toBe('')
  })
  it('handles expired or consumed reset credentials with a new-link action', async () => {
    const user = userEvent.setup()
    window.history.replaceState({}, '', '/reset-password#token=' + 'd'.repeat(64))
    const auth = authValue({ resetPassword: vi.fn().mockRejectedValue(new ApiClientError('This reset link is invalid or has expired.', { code: 'INVALID_RESET_TOKEN', status: 400 })) })
    renderAuth(<ResetPasswordForm />, { entry: '/reset-password', auth })
    await user.type(screen.getByLabelText('New password', { exact: true }), testPassword)
    await user.type(screen.getByLabelText('Confirm password', { exact: true }), testPassword)
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid or has expired')
    expect(screen.getByRole('link', { name: 'Request a new reset link' })).toBeVisible()
  })
})
