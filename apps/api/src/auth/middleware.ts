import type { Request, RequestHandler } from 'express';
import type { ApiError, PublicUser, UserRole } from '@krikbuzz/shared';
import type { AuthService } from './service.js';

export type AuthenticatedRequest = Request & {
  user?: PublicUser;
  authToken?: string;
};

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const parts = header.split(' ');
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer') {
    return null;
  }
  const token = parts[1]?.trim();
  return token ? token : null;
}

export function createAuthMiddleware(authService: AuthService) {
  const requireAuth: RequestHandler = async (req, res, next) => {
    const token = extractBearerToken(req);
    if (!token) {
      const payload: ApiError = {
        error: 'Authentication required',
        code: 'UNAUTHORIZED',
      };
      res.status(401).json(payload);
      return;
    }

    try {
      const user = await authService.validateBearerToken(token);
      if (!user) {
        const payload: ApiError = {
          error: 'Invalid or expired session token',
          code: 'UNAUTHORIZED',
        };
        res.status(401).json(payload);
        return;
      }

      const authReq = req as AuthenticatedRequest;
      authReq.user = user;
      authReq.authToken = token;
      next();
    } catch (err) {
      console.error('Auth middleware error:', err);
      const payload: ApiError = {
        error: 'Authentication verification failed',
        code: 'AUTH_ERROR',
      };
      res.status(500).json(payload);
    }
  };

  const requireRole = (role: UserRole): RequestHandler => {
    const roleCheck: RequestHandler = (req, res, next) => {
      const authReq = req as AuthenticatedRequest;
      if (!authReq.user) {
        const payload: ApiError = {
          error: 'Authentication required',
          code: 'UNAUTHORIZED',
        };
        res.status(401).json(payload);
        return;
      }
      if (authReq.user.role !== role) {
        const payload: ApiError = {
          error: 'Forbidden: insufficient permissions',
          code: 'FORBIDDEN',
        };
        res.status(403).json(payload);
        return;
      }
      next();
    };

    return (req, res, next) => {
      void requireAuth(req, res, (err) => {
        if (err) {
          next(err);
          return;
        }
        roleCheck(req, res, next);
      });
    };
  };

  return {
    requireAuth,
    requireRole,
    requireAdmin: requireRole('admin'),
  };
}
