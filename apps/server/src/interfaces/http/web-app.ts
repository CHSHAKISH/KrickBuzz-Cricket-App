import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import type { Request, RequestHandler, Response } from 'express';

const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

const ENCODINGS = [
  ['br', '.br'],
  ['gzip', '.gz'],
] as const;

interface WebFile {
  type: string;
  etag: string;
  body: Buffer;
  compressed: Map<string, Buffer>;
}

/**
 * Serves the built web app from memory. The files are few and small, were
 * compressed during the build, and are looked up by exact name, so a request
 * can never reach any other file on the server.
 */
export function webApp(directory: string): RequestHandler {
  const files = loadFiles(directory);
  const page = files.get('/index.html');
  if (!page) throw new Error(`No web app was found in ${directory}.`);

  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const file = files.get(req.path);
    if (file) {
      // The build puts a fingerprint of the content in these names.
      const forever = req.path.startsWith('/assets/');
      send(req, res, file, forever ? 'public, max-age=31536000, immutable' : 'no-cache');
    } else if (extname(req.path) === '' && !/^\/(api|ws)(\/|$)/.test(req.path)) {
      // Addresses such as /scorecard are pages inside the app.
      send(req, res, page, 'no-cache');
    } else {
      next();
    }
  };
}

function loadFiles(directory: string): Map<string, WebFile> {
  const files = new Map<string, WebFile>();
  if (!existsSync(directory)) return files;
  for (const name of readdirSync(directory, { recursive: true, encoding: 'utf8' })) {
    const path = join(directory, name);
    const type = CONTENT_TYPES[extname(name)];
    if (type === undefined || !statSync(path).isFile()) continue;
    const body = readFileSync(path);
    files.set(`/${name.split(sep).join('/')}`, {
      type,
      etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`,
      body,
      compressed: new Map(
        ENCODINGS.filter(([, suffix]) => existsSync(path + suffix)).map(([encoding, suffix]) => [
          encoding,
          readFileSync(path + suffix),
        ]),
      ),
    });
  }
  return files;
}

function send(req: Request, res: Response, file: WebFile, cacheControl: string): void {
  const encoding = req.acceptsEncodings([...file.compressed.keys(), 'identity']);
  const compressed = encoding === false ? undefined : file.compressed.get(encoding);
  res.set({
    'Content-Type': file.type,
    'Cache-Control': cacheControl,
    // Weak, because the compressed copies share it.
    ETag: `W/${file.etag}`,
    Vary: 'Accept-Encoding',
  });
  if (compressed && encoding !== false) res.set('Content-Encoding', encoding);
  // `send` answers 304 by itself when the browser already has this version.
  res.send(compressed ?? file.body);
}
