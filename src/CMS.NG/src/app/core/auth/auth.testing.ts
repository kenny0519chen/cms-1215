import { PROFILE_KEY } from './auth.service';

/** Builds an unsigned JWT-shaped token whose payload carries the given roles. */
export function fakeToken(roles: string[] | string): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replaceAll('=', '');
  return `${encode({ alg: 'HS256' })}.${encode({ sub: 'helen', role: roles })}.signature`;
}

/** Puts a signed-in user in session storage, as login would. */
export function signIn(roles: string[] | string = [], userName = '海倫'): string {
  const accessToken = fakeToken(roles);
  sessionStorage.setItem(PROFILE_KEY, JSON.stringify({ userId: 'helen', userName, accessToken }));
  return accessToken;
}
