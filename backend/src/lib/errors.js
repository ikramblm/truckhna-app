export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code, msg, details) => new HttpError(400, code, msg, details);
export const unauthorized = (code = 'UNAUTHENTICATED') => new HttpError(401, code);
export const paymentRequired = () => new HttpError(402, 'SUBSCRIPTION_REQUIRED', 'An active subscription is required');
export const forbidden = (code = 'FORBIDDEN') => new HttpError(403, code);
export const notFound = (code = 'NOT_FOUND') => new HttpError(404, code);
export const conflict = (code, msg) => new HttpError(409, code, msg);

export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
