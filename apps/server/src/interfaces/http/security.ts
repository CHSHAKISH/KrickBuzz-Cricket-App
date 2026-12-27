import helmet from 'helmet';
import type { RequestHandler } from 'express';

/** Only our own page may listen, for voice questions. We need nothing else. */
const PERMISSIONS = 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()';

/**
 * The browser keeps the login token, so the main defence is making injected
 * scripts unable to run: only our own files may load.
 */
export function securityHeaders(): RequestHandler {
  const headers = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        frameAncestors: ["'none'"],
      },
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
  return (req, res, next) => {
    res.set('Permissions-Policy', PERMISSIONS);
    headers(req, res, next);
  };
}
