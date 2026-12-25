import { Router, type RequestHandler } from 'express';
import type { ApiError } from '@krikbuzz/shared';
import {
  EmailConflictError,
  InvalidCredentialsError,
  type AuthService,
} from '../auth/service.js';
import type { AuthenticatedRequest } from '../auth/middleware.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
}): Router {
  const { authService, requireAuth } = options;
  const router = Router();

  router.post('/auth/signup', async (req, res) => {
    const body = (req.body ?? {}) as {
      email?: unknown;
      password?: unknown;
      name?: unknown;
    };

    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';

    if (!EMAIL_RE.test(email)) {
      sendError(res, 400, 'Please provide a valid email address', 'INVALID_EMAIL');
      return;
    }
    if (password.length < 6) {
      sendError(
        res,
        400,
        'Password must be at least 6 characters long',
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
      const result = await authService.signup({ email, password, name });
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

  router.post('/auth/login', async (req, res) => {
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
