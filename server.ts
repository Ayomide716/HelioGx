import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const DISK_CACHE_DIR = path.join(os.tmpdir(), 'helios-textures');

// Strict allowlist of CORS-enabled high-res planetary texture assets (no arbitrary URL proxying)
const PLANET_TEXTURE_ALLOWLIST: Record<string, string> = {
  sun_2k: 'https://www.solarsystemscope.com/textures/download/2k_sun.jpg',
  sun_8k: 'https://www.solarsystemscope.com/textures/download/8k_sun.jpg',
  mercury_2k: 'https://www.solarsystemscope.com/textures/download/2k_mercury.jpg',
  mercury_8k: 'https://www.solarsystemscope.com/textures/download/8k_mercury.jpg',
  venus_surface_2k: 'https://www.solarsystemscope.com/textures/download/2k_venus_surface.jpg',
  venus_surface_8k: 'https://www.solarsystemscope.com/textures/download/8k_venus_surface.jpg',
  venus_atmo_2k: 'https://www.solarsystemscope.com/textures/download/2k_venus_atmosphere.jpg',
  venus_atmo_4k: 'https://www.solarsystemscope.com/textures/download/4k_venus_atmosphere.jpg',
  earth_day_2k: 'https://www.solarsystemscope.com/textures/download/2k_earth_daymap.jpg',
  earth_day_8k: 'https://www.solarsystemscope.com/textures/download/8k_earth_daymap.jpg',
  earth_normal_2k: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_normal_2048.jpg',
  earth_specular_2k: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_specular_2048.jpg',
  earth_clouds_1k: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_clouds_1024.png',
  earth_night_2k: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_lights_2048.png',
  earth_night_8k: 'https://www.solarsystemscope.com/textures/download/8k_earth_nightmap.jpg',
  moon_1k: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/moon_1024.jpg',
  moon_8k: 'https://www.solarsystemscope.com/textures/download/8k_moon.jpg',
  mars_2k: 'https://www.solarsystemscope.com/textures/download/2k_mars.jpg',
  jupiter_2k: 'https://www.solarsystemscope.com/textures/download/2k_jupiter.jpg',
  jupiter_8k: 'https://www.solarsystemscope.com/textures/download/8k_jupiter.jpg',
  saturn_2k: 'https://www.solarsystemscope.com/textures/download/2k_saturn.jpg',
  saturn_8k: 'https://www.solarsystemscope.com/textures/download/8k_saturn.jpg',
  saturn_ring_2k: 'https://www.solarsystemscope.com/textures/download/2k_saturn_ring_alpha.png',
  saturn_ring_8k: 'https://www.solarsystemscope.com/textures/download/8k_saturn_ring_alpha.png',
  uranus_2k: 'https://www.solarsystemscope.com/textures/download/2k_uranus.jpg',
  neptune_2k: 'https://www.solarsystemscope.com/textures/download/2k_neptune.jpg',
  stars_2k: 'https://www.solarsystemscope.com/textures/download/2k_stars_milky_way.jpg',
  stars_8k: 'https://www.solarsystemscope.com/textures/download/8k_stars_milky_way.jpg',
};

interface CachedTexture {
  buffer: Buffer;
  contentType: string;
}

const textureCache = new Map<string, CachedTexture>();
const inflightFetches = new Map<string, Promise<CachedTexture>>();
const MAX_CACHED_TEXTURES = 48;
let upstreamCooldownUntil = 0;

function sendTextureResponse(res: express.Response, tex: CachedTexture) {
  res.setHeader('Content-Type', tex.contentType);
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.send(tex.buffer);
}

async function readDiskCachedTexture(key: string, remoteUrl: string): Promise<CachedTexture | null> {
  try {
    const ext = remoteUrl.endsWith('.png') ? '.png' : '.jpg';
    const filePath = path.join(DISK_CACHE_DIR, `${key}${ext}`);
    const buffer = await fs.readFile(filePath);
    if (buffer.byteLength < 1024) return null;
    return {
      buffer,
      contentType: ext === '.png' ? 'image/png' : 'image/jpeg',
    };
  } catch {
    return null;
  }
}

async function writeDiskCachedTexture(key: string, remoteUrl: string, buffer: Buffer): Promise<void> {
  try {
    await fs.mkdir(DISK_CACHE_DIR, { recursive: true });
    const ext = remoteUrl.endsWith('.png') ? '.png' : '.jpg';
    const filePath = path.join(DISK_CACHE_DIR, `${key}${ext}`);
    await fs.writeFile(filePath, buffer);
  } catch {
    // Best-effort disk cache
  }
}

function getImageBetaClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/planet-texture/:key', async (req, res) => {
    const key = String(req.params.key || '');
    const remoteUrl = PLANET_TEXTURE_ALLOWLIST[key];
    if (!remoteUrl) {
      res.status(404).json({ error: 'Unknown texture key' });
      return;
    }

    const cached = textureCache.get(key);
    if (cached) {
      sendTextureResponse(res, cached);
      return;
    }

    const diskCached = await readDiskCachedTexture(key, remoteUrl);
    if (diskCached) {
      if (textureCache.size >= MAX_CACHED_TEXTURES) {
        const oldestKey = textureCache.keys().next().value;
        if (oldestKey) textureCache.delete(oldestKey);
      }
      textureCache.set(key, diskCached);
      sendTextureResponse(res, diskCached);
      return;
    }

    if (Date.now() < upstreamCooldownUntil) {
      res.status(429).json({ error: 'Upstream texture cooldown active' });
      return;
    }

    try {
      let pending = inflightFetches.get(key);
      if (!pending) {
        pending = (async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 14_000);
          try {
            const upstream = await fetch(remoteUrl, { signal: controller.signal });
            if (upstream.status === 429) {
              upstreamCooldownUntil = Date.now() + 30_000;
              throw new Error('HTTP 429');
            }
            if (!upstream.ok) {
              throw new Error(`HTTP ${upstream.status}`);
            }

            const contentType = upstream.headers.get('content-type') || 'image/jpeg';
            const arrayBuf = await upstream.arrayBuffer();
            const buffer = Buffer.from(arrayBuf);

            if (textureCache.size >= MAX_CACHED_TEXTURES) {
              const oldestKey = textureCache.keys().next().value;
              if (oldestKey) textureCache.delete(oldestKey);
            }
            const entry = { buffer, contentType };
            textureCache.set(key, entry);
            void writeDiskCachedTexture(key, remoteUrl, buffer);
            return entry;
          } finally {
            clearTimeout(timer);
            inflightFetches.delete(key);
          }
        })();
        inflightFetches.set(key, pending);
      }

      const entry = await pending;
      sendTextureResponse(res, entry);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Texture fetch failed';
      if (message.includes('429')) {
        res.status(429).json({ error: message });
      } else {
        res.status(502).json({ error: message });
      }
    }
  });

  app.post('/api/layered-svg', async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    const imageBetaAi = getImageBetaClient();
    if (!imageBetaAi) {
      res.status(400).json({
        error: 'GEMINI_API_KEY is not configured. Add a paid API key in Settings > Secrets.',
      });
      return;
    }

    try {
      const interaction = await imageBetaAi.interactions.create({
        model: 'gemini-nano-banana-3',
        input: prompt,
        generation_config: {
          image_config: { task: 'svg_layering' },
          thinking_level: 'medium',
        },
        store: false,
      });

      let svgContent = '';
      let previewDataUrl: string | undefined;

      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'image' && block.data) {
              if (block.mime_type === 'image/svg+xml') {
                svgContent = Buffer.from(block.data, 'base64').toString('utf-8');
              } else {
                const mime = block.mime_type || 'image/png';
                previewDataUrl = `data:${mime};base64,${block.data}`;
              }
            }
          }
        }
      }

      if (!svgContent) {
        res.status(502).json({
          error: `Nano Banana 3 did not return an SVG layer output (status: ${interaction.status ?? 'unknown'}).`,
        });
        return;
      }

      res.json({ svg: svgContent, previewDataUrl });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'SVG generation failed';
      res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HeliosXR server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
