import session from 'express-session';
import bcrypt from 'bcrypt';
import express from 'express';

export function buildSessionMiddleware(secret, store) {
  return session({
    secret,
    resave: false,
    saveUninitialized: false,
    store,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 1000 * 60 * 60 * 24 * 30,
    },
  });
}

export function loginRouter(passwordHash) {
  const router = express.Router();
  router.post('/login', async (req, res) => {
    try {
      const { password } = req.body || {};
      if (!password || !passwordHash || !(await bcrypt.compare(password, passwordHash))) {
        return res.status(401).json({ error: 'Invalid password' });
      }
      req.session.authenticated = true;
      res.json({ ok: true });
    } catch (err) {
      console.error('login failed', err);
      res.status(500).json({ error: 'Login failed' });
    }
  });
  return router;
}

export function requireAuth(req, res, next) {
  if (req.session && req.session.authenticated) return next();
  res.status(401).json({ error: 'Not authenticated' });
}
