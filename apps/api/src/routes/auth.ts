import { Router, type RequestHandler } from 'express';
import { normalizeAvatarCode, type ApiError, type AvatarRef } from '@krikbuzz/shared';
import {
  EmailConflictError,
  InvalidCredentialsError,
  type AuthService,
} from '../auth/service.js';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import type { SlidingWindowRateLimiter } from '../services/rate-limiter.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_LENGTH = 128;

function sendError(
  res: Parameters<RequestHandler>[1],
  status: number,
  error: string,
  code?: string,
): void {
  const payload: ApiError = code ? { error, code } : { error };
  res.status(status).json(payload);
}

export function createAuthRouter(options: {
  authService: AuthService;
  requireAuth: RequestHandler;
  authRateLimiter?: SlidingWindowRateLimiter;
}): Router {
  const { authService, requireAuth, authRateLimiter } = options;
  const router = Router();

  const checkAuthRateLimit: RequestHandler = (req, res, next) => {
    if (!authRateLimiter) {
      next();
      return;
    }
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const result = authRateLimiter.consume(key);
    if (!result.allowed) {
      res.setHeader(
        'Retry-After',
        String(Math.ceil(result.retryAfterMs / 1000)),
      );
      sendError(
        res,
        429,
        'Too many authentication attempts. Please try again later.',
        'AUTH_RATE_LIMIT_EXCEEDED',
      );
      return;
    }
    next();
  };

  router.post('/auth/signup', checkAuthRateLimit, async (req, res) => {
    const body = (req.body ?? {}) as {
      email?: unknown;
      password?: unknown;
      name?: unknown;
      image?: unknown;
    };

    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const hasImage = Object.prototype.hasOwnProperty.call(body, 'image');
    const normalizedImage = hasImage ? normalizeAvatarCode(body.image) : null;

    if (hasImage && normalizedImage === undefined) {
      sendError(res, 400, 'Invalid avatar selection', 'INVALID_AVATAR');
      return;
    }

    if (!EMAIL_RE.test(email)) {
      sendError(res, 400, 'Please provide a valid email address', 'INVALID_EMAIL');
      return;
    }
    if (password.length < 6 || password.length > MAX_PASSWORD_LENGTH) {
      sendError(
        res,
        400,
        `Password must be between 6 and ${MAX_PASSWORD_LENGTH} characters long`,
        'INVALID_PASSWORD',
      );
      return;
    }
    if (name.length < 1 || name.length > 80) {
      sendError(
        res,
        400,
        'Name must be between 1 and 80 characters',
        'INVALID_NAME',
      );
      return;
    }

    try {
      // Strictly ignore any role field supplied by the client.
      const result = await authService.signup({
        email,
        password,
        name,
        ...(hasImage ? { image: normalizedImage ?? null } : {}),
      });
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof EmailConflictError) {
        sendError(res, 409, err.message, 'EMAIL_EXISTS');
        return;
      }
      console.error('POST /api/auth/signup failed:', err);
      sendError(res, 500, 'Unable to create account', 'SIGNUP_ERROR');
    }
  });

  router.post('/auth/login', checkAuthRateLimit, async (req, res) => {
    const body = (req.body ?? {}) as {
      email?: unknown;
      password?: unknown;
    };

    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      sendError(res, 400, 'Email and password are required', 'MISSING_CREDENTIALS');
      return;
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      sendError(res, 401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
      return;
    }

    try {
      const result = await authService.login({ email, password });
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof InvalidCredentialsError) {
        sendError(res, 401, err.message, 'INVALID_CREDENTIALS');
        return;
      }
      console.error('POST /api/auth/login failed:', err);
      sendError(res, 500, 'Unable to sign in', 'LOGIN_ERROR');
    }
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    const authReq = req as AuthenticatedRequest;
    res.json({ user: authReq.user });
  });

  router.patch('/auth/profile', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (!authService.updateProfile) {
      sendError(res, 501, 'Profile updates are not supported', 'NOT_IMPLEMENTED');
      return;
    }

    const body = (req.body ?? {}) as { name?: unknown; image?: unknown };
    const hasName = Object.prototype.hasOwnProperty.call(body, 'name');
    const hasImage = Object.prototype.hasOwnProperty.call(body, 'image');

    if (!hasName && !hasImage) {
      sendError(res, 400, 'Provide name or image to update', 'EMPTY_UPDATE');
      return;
    }

    const update: { name?: string; image?: AvatarRef } = {};
    if (hasName) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 1 || name.length > 80) {
        sendError(
          res,
          400,
          'Name must be between 1 and 80 characters',
          'INVALID_NAME',
        );
        return;
      }
      update.name = name;
    }

    if (hasImage) {
      const code = normalizeAvatarCode(body.image);
      if (code === undefined) {
        sendError(res, 400, 'Invalid avatar selection', 'INVALID_AVATAR');
        return;
      }
      update.image = code;
    }

    try {
      const updated = await authService.updateProfile(authReq.user!.id, update);
      if (!updated) {
        sendError(res, 404, 'User not found', 'USER_NOT_FOUND');
        return;
      }
      res.json({ user: updated });
    } catch (err) {
      console.error('PATCH /api/auth/profile failed:', err);
      sendError(res, 500, 'Unable to update profile', 'PROFILE_UPDATE_ERROR');
    }
  });

  router.post('/auth/logout', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    try {
      if (authReq.authToken) {
        await authService.logout(authReq.authToken);
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/auth/logout failed:', err);
      sendError(res, 500, 'Unable to log out', 'LOGOUT_ERROR');
    }
  });

  return router;
}
