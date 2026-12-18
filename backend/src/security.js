import { jwtVerify } from 'jose';

// Production identity provider must issue signed JWTs with sub and role claims.
// No demo authentication bypass is provided.
export async function requireAuth(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token || !process.env.JWT_SECRET) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const { payload } = await jwtVerify(token, secret);
    if (!payload.sub || !['officer', 'manager', 'admin'].includes(payload.role)) {
      return res.status(401).json({ error: 'Invalid identity' });
    }
    req.user = { id: payload.sub, role: payload.role };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role)
    ? next()
    : res.status(403).json({ error: 'Insufficient permissions' });
