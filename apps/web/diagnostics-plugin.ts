import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

const SAFE = /^[\w.-]{1,80}$/;
const MAX_BODY = 8 * 1024 * 1024;

/**
 * Dev-server only. The /check page posts every take here and it lands in
 * apps/web/.diagnostics/<session>/ as JSON (pitch frames) + WAV (raw microphone),
 * where scripts/analyze-diagnostics.ts picks it up. Nothing leaves the machine.
 */
export function diagnostics(): Plugin {
  return {
    name: 'tonelab-diagnostics',
    apply: 'serve',
    configureServer(server) {
      const root = path.join(server.config.root, '.diagnostics');
      server.middlewares.use('/__diagnostics', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          return res.end();
        }
        const chunks: Buffer[] = [];
        let size = 0;
        req.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BODY) req.destroy();
          else chunks.push(chunk);
        });
        req.on('end', () => {
          try {
            const { session, name, wavBase64, ...rest } = JSON.parse(
              Buffer.concat(chunks).toString(),
            );
            if (!SAFE.test(session) || !SAFE.test(name)) throw new Error('bad session or name');
            const dir = path.join(root, session);
            mkdirSync(dir, { recursive: true });
            writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(rest));
            if (wavBase64)
              writeFileSync(path.join(dir, `${name}.wav`), Buffer.from(wavBase64, 'base64'));
            res.statusCode = 204;
          } catch (error) {
            res.statusCode = 400;
            res.write(String(error));
          }
          res.end();
        });
      });
    },
  };
}
