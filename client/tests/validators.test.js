import { describe, expect, it } from 'vitest';
import { fieldErrors, validateLogin, validatePassword, validateRegister } from '../src/utils/validators.js';
import { formatMinor, timeAgo } from '../src/utils/format.js';

describe('validatePassword', () => {
  it.each([
    ['short1A', 'at least 8'],
    ['alllowercase1', 'uppercase'],
    ['ALLUPPERCASE1', 'lowercase'],
    ['NoDigitsHere', 'number'],
  ])('rejects %s', (pw, text) => expect(validatePassword(pw)).toContain(text));
  it('accepts a strong password', () => expect(validatePassword('Passw0rdTest')).toBeNull());
});

describe('form validation', () => {
  it('returns an error per invalid register field', () => {
    const e = validateRegister({ fullName: 'A', email: 'nope', password: 'weak', confirmPassword: 'other' });
    expect(Object.keys(e).sort()).toEqual(['confirmPassword', 'email', 'fullName', 'password']);
  });
  it('accepts valid registration values', () => {
    expect(validateRegister({ fullName: 'Ada Lovelace', email: 'ada@example.com', password: 'Passw0rdTest', confirmPassword: 'Passw0rdTest' })).toEqual({});
  });
  it('validates login', () => {
    expect(validateLogin({ email: '', password: '' })).toEqual({ email: 'Enter a valid email address', password: 'Password is required' });
  });
  it('maps API validation errors to fields', () => {
    expect(fieldErrors({ errors: [{ field: 'email', message: 'bad' }, { message: 'no field' }] })).toEqual({ email: 'bad' });
  });
});

describe('format helpers', () => {
  it('formats minor currency units', () => expect(formatMinor(49900, 'inr')).toContain('499'));
  it('describes relative time', () => {
    expect(timeAgo(new Date())).toBe('just now');
    expect(timeAgo(new Date(Date.now() - 2 * 3600 * 1000))).toBe('2h ago');
  });
});
