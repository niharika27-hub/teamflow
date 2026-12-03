import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Login from '../src/pages/auth/Login.jsx';
import Register from '../src/pages/auth/Register.jsx';
import ForgotPassword from '../src/pages/auth/ForgotPassword.jsx';
import { ApiError } from '../src/services/api.js';
import { authApi } from '../src/services/endpoints.js';
import { makeAuth, renderApp } from './utils.jsx';

vi.mock('../src/services/endpoints.js', () => ({
  authApi: {
    register: vi.fn(),
    devOutbox: vi.fn().mockResolvedValue({ emails: [] }),
    resendVerification: vi.fn(),
    requestLoginOtp: vi.fn(),
    forgot: vi.fn(),
  },
}));

beforeEach(() => vi.clearAllMocks());

describe('Login form', () => {
  it('offers email-code sign-in from the forgot-password page', () => {
    renderApp(<ForgotPassword />, { auth: makeAuth({ status: 'guest' }) });
    expect(screen.getByRole('link', { name: 'Sign in with an email code' })).toHaveAttribute('href', '/login');
  });

  it('validates the email and shows the development reset link when captured', async () => {
    authApi.forgot.mockResolvedValue({});
    authApi.devOutbox.mockResolvedValue({
      emails: [{ subject: 'Reset your TeamFlow password', link: 'http://localhost:5173/reset-password?token=reset-token' }],
    });
    renderApp(<ForgotPassword />, { auth: makeAuth({ status: 'guest' }) });
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(authApi.forgot).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Email'), 'Ada@Example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    await waitFor(() => expect(authApi.forgot).toHaveBeenCalledWith('ada@example.com'));
    expect(await screen.findByRole('link', { name: 'Open development reset link' }))
      .toHaveAttribute('href', 'http://localhost:5173/reset-password?token=reset-token');
  });

  it('shows validation messages and does not call the API when fields are empty', async () => {
    const auth = makeAuth({ status: 'guest' });
    renderApp(<Login />, { auth });
    await userEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('submits valid credentials', async () => {
    const auth = makeAuth({ status: 'guest' });
    auth.login.mockResolvedValue({ accessToken: 't' });
    renderApp(<Login />, { auth });
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Passw0rdTest');
    await userEvent.click(screen.getByRole('button', { name: /log in/i }));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'Passw0rdTest' }));
  });

  it('shows the server error for invalid credentials', async () => {
    const auth = makeAuth({ status: 'guest' });
    auth.login.mockRejectedValue(new ApiError('Invalid email or password', 401, 'INVALID_CREDENTIALS'));
    renderApp(<Login />, { auth });
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'WrongPass1');
    await userEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  it('does not show an email verification prompt for account errors', async () => {
    const auth = makeAuth({ status: 'guest' });
    auth.login.mockRejectedValue(new ApiError('This account has been suspended', 403, 'ACCOUNT_SUSPENDED'));
    renderApp(<Login />, { auth });
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Passw0rdTest');
    await userEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This account has been suspended');
    expect(screen.queryByRole('button', { name: /resend verification email/i })).not.toBeInTheDocument();
  });

  it('never displays the email code returned by a development outbox', async () => {
    const auth = makeAuth({ status: 'guest' });
    auth.loginWithOtp.mockResolvedValue({});
    authApi.requestLoginOtp.mockResolvedValue({});
    authApi.devOutbox.mockResolvedValue({
      emailMode: 'development-outbox',
      emails: [{ subject: 'Your TeamFlow sign-in code', text: 'Your TeamFlow sign-in code is: 123456' }],
    });
    renderApp(<Login />, { auth });
    await userEvent.click(screen.getByRole('button', { name: 'Use email code' }));
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send sign-in code' }));
    await waitFor(() => expect(authApi.requestLoginOtp).toHaveBeenCalledWith('ada@example.com'));
    expect(await screen.findByRole('status')).toHaveTextContent('a sign-in code has been sent');
    expect(screen.queryByText(/Development sign-in code/)).not.toBeInTheDocument();
    expect(screen.queryByText('123456')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('6-digit sign-in code'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify code and log in' }));
    await waitFor(() => expect(auth.loginWithOtp).toHaveBeenCalledWith({ email: 'ada@example.com', code: '123456' }));
  });

  it('does not require email verification before requesting an OTP', async () => {
    authApi.requestLoginOtp.mockResolvedValue({});
    authApi.devOutbox.mockResolvedValue({
      emails: [{ subject: 'Verify your TeamFlow email', link: 'http://localhost:5173/verify-email?token=verify-token' }],
    });
    renderApp(<Login />, { auth: makeAuth({ status: 'guest' }) });
    await userEvent.click(screen.getByRole('button', { name: 'Use email code' }));
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send sign-in code' }));
    expect(await screen.findByRole('status')).toHaveTextContent('a sign-in code has been sent');
    expect(authApi.devOutbox).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Open development verification link' })).not.toBeInTheDocument();
  });
});

describe('Register form', () => {
  const fill = async (v) => {
    await userEvent.type(screen.getByLabelText('Full name'), v.fullName);
    await userEvent.type(screen.getByLabelText('Email'), v.email);
    await userEvent.type(screen.getByLabelText('Password'), v.password);
    await userEvent.type(screen.getByLabelText('Confirm password'), v.confirm);
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
  };

  it('validates every field before calling the API', async () => {
    renderApp(<Register />, { auth: makeAuth({ status: 'guest' }) });
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText('Full name must be at least 2 characters')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it('reports mismatched passwords', async () => {
    renderApp(<Register />, { auth: makeAuth({ status: 'guest' }) });
    await fill({ fullName: 'Ada Lovelace', email: 'ada@example.com', password: 'Passw0rdTest', confirm: 'Different1' });
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it('shows the check-your-email screen after a successful registration', async () => {
    authApi.register.mockResolvedValue({});
    authApi.devOutbox.mockResolvedValue({
      emails: [{ subject: 'Verify your TeamFlow email', link: 'http://localhost:5173/verify-email?token=test-token' }],
    });
    renderApp(<Register />, { auth: makeAuth({ status: 'guest' }) });
    await fill({ fullName: 'Ada Lovelace', email: 'ada@example.com', password: 'Passw0rdTest', confirm: 'Passw0rdTest' });
    expect(await screen.findByText('Check your email')).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Open development verification link' }))
      .toHaveAttribute('href', 'http://localhost:5173/verify-email?token=test-token');
  });

  it('shows a friendly message for a duplicate email', async () => {
    authApi.register.mockRejectedValue(new ApiError('exists', 409, 'EMAIL_TAKEN'));
    renderApp(<Register />, { auth: makeAuth({ status: 'guest' }) });
    await fill({ fullName: 'Ada Lovelace', email: 'ada@example.com', password: 'Passw0rdTest', confirm: 'Passw0rdTest' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists/i);
  });
});
