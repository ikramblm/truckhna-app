import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const COOKIE_NAME = 'th_session';

export function signSession(user) {
  return jwt.sign({ sub: user.id, role: user.role, tv: user.token_version }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

export function verifySession(token) {
  return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
}

export function setSessionCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'strict',
    path: '/',
    maxAge: 7 * 24 * 3600 * 1000,
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: config.isProd, sameSite: 'strict', path: '/' });
}
