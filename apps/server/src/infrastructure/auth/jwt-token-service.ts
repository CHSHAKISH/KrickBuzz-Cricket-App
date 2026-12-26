import { errors, jwtVerify, SignJWT } from 'jose';
import type { Session, TokenService } from '../../application/auth/ports.js';

const ALGORITHM = 'HS256';
const ISSUER = 'krikbuzz-live';

/** The token never holds the role. That is looked up on each request instead. */
export class JwtTokenService implements TokenService {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly lifetimeSeconds = 24 * 60 * 60,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  issue({ userId, version }: Session): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ ver: version })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(ISSUER)
      .setIssuedAt(now)
      .setExpirationTime(now + this.lifetimeSeconds)
      .sign(this.key);
  }

  async verify(token: string): Promise<Session | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        // Fixing the algorithm blocks tokens that claim "none" or another method.
        algorithms: [ALGORITHM],
        issuer: ISSUER,
        audience: ISSUER,
        requiredClaims: ['sub', 'exp'],
      });
      const { sub: userId, ver: version } = payload;
      return userId !== undefined && typeof version === 'number' ? { userId, version } : null;
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  }
}
