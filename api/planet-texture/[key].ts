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

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const rawKey = url.searchParams.get('key') || url.pathname.split('/').pop() || '';
  const key = decodeURIComponent(rawKey);
  const remoteUrl = PLANET_TEXTURE_ALLOWLIST[key];

  if (!remoteUrl) {
    return Response.json({ error: 'Unknown texture key' }, { status: 404 });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);

  try {
    const upstream = await fetch(remoteUrl, { signal: controller.signal });
    if (!upstream.ok) {
      return Response.json(
        { error: `Upstream HTTP ${upstream.status}` },
        { status: upstream.status }
      );
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const arrayBuf = await upstream.arrayBuffer();

    return new Response(arrayBuf, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Texture fetch failed';
    return Response.json({ error: message }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
