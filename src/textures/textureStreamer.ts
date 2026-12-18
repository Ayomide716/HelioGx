import * as THREE from 'three';
import type { TextureLoadProgress } from '../types.ts';

export interface TextureRequest {
  key: string;
  label: string;
  isSRGB: boolean;
  directCorsUrl?: string;
  onLoad: (texture: THREE.Texture) => void;
}

const DIRECT_THREEJS_URLS: Record<string, string> = {
  earth_normal_2k:
    'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_normal_2048.jpg',
  earth_specular_2k:
    'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_specular_2048.jpg',
  earth_clouds_1k:
    'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_clouds_1024.png',
  earth_night_2k:
    'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_lights_2048.png',
  moon_1k:
    'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/moon_1024.jpg',
};

const FALLBACK_THREEJS_URLS: Record<string, string> = {
  earth_day_2k:
    'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_atmos_2048.jpg',
};

class RateLimitedError extends Error {
  constructor(url: string) {
    super(`HTTP 429 rate limited for ${url}`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function detectGpuTier(): {
  isMobile: boolean;
  isSoftwareGl: boolean;
  maxTextureSize: number;
  preferUltraRes: boolean;
} {
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  let maxTextureSize = 2048;
  let isSoftwareGl = false;

  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) {
      isSoftwareGl = true;
    } else {
      maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    isSoftwareGl = true;
  }

  return {
    isMobile,
    isSoftwareGl,
    maxTextureSize,
    preferUltraRes: !isMobile && !isSoftwareGl && maxTextureSize >= 8192,
  };
}

function loadBitmapAsTexture(
  url: string,
  isSRGB: boolean,
  anisotropy: number,
  timeoutMs = 15000
): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    fetch(url, { mode: 'cors', cache: 'force-cache', signal: controller.signal })
      .then((res) => {
        if (res.status === 429) {
          throw new RateLimitedError(url);
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob);
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          URL.revokeObjectURL(objectUrl);
          const tex = new THREE.Texture(img);
          tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.anisotropy = anisotropy;
          tex.needsUpdate = true;
          resolve(tex);
        };
        img.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          reject(new Error(`Image decode failed for ${url}`));
        };
        img.src = objectUrl;
      })
      .catch(reject)
      .finally(() => window.clearTimeout(timer));
  });
}

export class ProgressiveTextureStreamer {
  private disposed = false;
  private ownedTextures: THREE.Texture[] = [];
  private apiRateLimitedUntil = 0;

  private async loadRequest(
    current: TextureRequest,
    maxAnisotropy: number
  ): Promise<THREE.Texture | null> {
    const directUrl = current.directCorsUrl || DIRECT_THREEJS_URLS[current.key];
    const fallbackCdnUrl = FALLBACK_THREEJS_URLS[current.key];
    const proxyUrl = `/api/planet-texture/${encodeURIComponent(current.key)}`;

    // 1. Prefer direct CORS CDN URLs first so we don't consume preview-gateway quota
    if (directUrl) {
      try {
        return await loadBitmapAsTexture(directUrl, current.isSRGB, maxAnisotropy);
      } catch {
        // Fall through to proxy
      }
    }

    // 2. Try local /api proxy unless we recently received a 429 rate-limit response
    if (!this.disposed && Date.now() >= this.apiRateLimitedUntil) {
      try {
        return await loadBitmapAsTexture(proxyUrl, current.isSRGB, maxAnisotropy);
      } catch (err) {
        if (err instanceof RateLimitedError) {
          this.apiRateLimitedUntil = Date.now() + 30_000;
        }
      }
    }

    // 3. Last-resort direct fallback (e.g. Three.js Earth map) if proxy failed or rate-limited
    if (fallbackCdnUrl && !this.disposed) {
      try {
        return await loadBitmapAsTexture(fallbackCdnUrl, current.isSRGB, maxAnisotropy);
      } catch {
        return null;
      }
    }

    return null;
  }

  async streamSingle(
    request: TextureRequest,
    maxAnisotropy: number
  ): Promise<boolean> {
    if (this.disposed) return false;
    const loadedTex = await this.loadRequest(request, maxAnisotropy);
    if (this.disposed) {
      loadedTex?.dispose();
      return false;
    }
    if (loadedTex) {
      this.ownedTextures.push(loadedTex);
      request.onLoad(loadedTex);
      return true;
    }
    return false;
  }

  async streamAll(
    requests: TextureRequest[],
    maxAnisotropy: number,
    onProgress: (progress: TextureLoadProgress) => void
  ): Promise<void> {
    const total = requests.length;
    let loaded = 0;
    let failedCount = 0;

    onProgress({
      loaded: 0,
      total,
      percent: 0,
      currentLabel: 'Initializing procedural surfaces...',
      failedCount: 0,
      done: false,
    });

    // Gentle concurrency (2 workers + 55ms spacing) avoids tripping preview gateway rate limits
    const concurrency = 2;
    let index = 0;

    const worker = async () => {
      while (index < requests.length && !this.disposed) {
        const current = requests[index++];
        if (!current) break;

        const loadedTex = await this.loadRequest(current, maxAnisotropy);

        if (this.disposed) {
          loadedTex?.dispose();
          return;
        }

        if (loadedTex) {
          this.ownedTextures.push(loadedTex);
          current.onLoad(loadedTex);
        } else {
          failedCount++;
        }

        loaded++;
        onProgress({
          loaded,
          total,
          percent: Math.round((loaded / Math.max(1, total)) * 100),
          currentLabel: current.label,
          failedCount,
          done: loaded >= total,
        });

        if (index < requests.length && !this.disposed) {
          await sleep(55);
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, requests.length) }, () =>
      worker()
    );
    await Promise.all(workers);

    if (!this.disposed) {
      onProgress({
        loaded,
        total,
        percent: 100,
        currentLabel: failedCount > 0 ? 'Procedural fallback active where offline' : 'All planetary maps synced',
        failedCount,
        done: true,
      });
    }
  }

  dispose() {
    this.disposed = true;
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures = [];
  }
}
