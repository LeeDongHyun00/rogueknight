// Quality tiers (RENDER track). See docs/CONTRACTS.md.
//   high — desktop: 4x MSAA + alpha-to-coverage, 12-tap soft shadows, GTAO, SMAA, 2-pass god rays, 6-mip bloom, camera motion blur, CA, grain
//   med  — phones/tablets: FXAA, 1-pass god rays, 5-mip bloom from quarter res, grain; no AO/MB/CA
//   low  — weak devices: FXAA, cheap rays + bloom, 0.8 render scale, no grain
// URL overrides:
//   ?q=high|med|low            force tier
//   ?fx=ao:0,bloom:1,mb:1,...   toggle individual effects (keys = quality.post fields)
//   ?rs=0.75                   fixed internal render scale (disables dynamic resolution)
//   ?dynres=0                  disable dynamic resolution

const TIERS = {
  high: {
    dprCap: 1.5, shadowMapSize: 2048, grassDensity: 1, renderScale: 1, minRenderScale: 0.6,
    post: {
      bloom: true, bloomLevels: 6, bloomStart: 2,
      ao: true, aoSamples: 16, aoHalfRes: true,
      godRays: true, raySamples: 16, rayDiv: 2,
      aa: 'smaa', motionBlur: true, mbSamples: 8,
      grain: true, chromatic: true, vignette: true, dof: false, integrate: true,
      msaa: 4, shadowTaps: 12, shadowSoft: 1.5,
    },
  },
  med: {
    dprCap: 1, shadowMapSize: 1024, grassDensity: 0.45, renderScale: 1, minRenderScale: 0.6,
    post: {
      bloom: true, bloomLevels: 5, bloomStart: 4,
      ao: false, aoSamples: 8, aoHalfRes: true,
      godRays: true, raySamples: 10, rayDiv: 4,
      aa: 'fxaa', motionBlur: false, mbSamples: 6,
      grain: true, chromatic: false, vignette: true, dof: false, integrate: true,
      msaa: 0, shadowTaps: 5, shadowSoft: 1,
    },
  },
  low: {
    dprCap: 1, shadowMapSize: 512, grassDensity: 0.2, renderScale: 0.8, minRenderScale: 0.5,
    post: {
      bloom: true, bloomLevels: 4, bloomStart: 4,
      ao: false, aoSamples: 8, aoHalfRes: true,
      godRays: true, raySamples: 8, rayDiv: 4,
      aa: 'fxaa', motionBlur: false, mbSamples: 6,
      grain: false, chromatic: false, vignette: true, dof: false, integrate: true,
      msaa: 0, shadowTaps: 5, shadowSoft: 1,
    },
  },
};

function detectMobile() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean' && navigator.userAgentData.mobile) return true;
  if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|Opera Mini|IEMobile/i.test(ua)) return true;
  // iPadOS reports a desktop Mac UA but has multi-touch.
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const hover = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches;
  const small = typeof screen !== 'undefined' && Math.min(screen.width, screen.height) < 900;
  return coarse && !hover && small;
}

function parseFx(str, post) {
  if (!str) return;
  const alias = { mb: 'motionBlur', ca: 'chromatic', rays: 'godRays' };
  for (const part of String(str).split(',')) {
    const [k0, v] = part.split(':');
    const k = alias[k0] || k0;
    if (!(k in post)) continue;
    if (k === 'aa') post.aa = v;
    else if (typeof post[k] === 'number') post[k] = Number(v);
    else post[k] = v !== '0' && v !== 'false' && v !== 'off';
  }
}

export function detectQuality(params) {
  params = params || new URLSearchParams();
  const isMobile = detectMobile();
  let tier = params.get('q');
  if (!TIERS[tier]) {
    tier = isMobile ? 'med' : 'high';
    // Weak devices (few cores / little memory) drop a tier.
    const mem = typeof navigator !== 'undefined' ? navigator.deviceMemory : undefined;
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
    if ((mem && mem <= 2) || (cores && cores <= 2)) tier = isMobile ? 'low' : 'med';
  }
  const T = TIERS[tier];
  const post = { ...T.post };
  parseFx(params.get('fx'), post);
  const devDpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  const rsParam = parseFloat(params.get('rs'));
  const fixedScale = rsParam > 0.2 && rsParam <= 1;
  return {
    tier,
    isMobile,
    dpr: Math.min(devDpr, T.dprCap),
    shadowMapSize: T.shadowMapSize,
    grassDensity: T.grassDensity,
    post,
    renderScale: fixedScale ? rsParam : T.renderScale,  // initial internal resolution scale
    minRenderScale: T.minRenderScale,
    maxRenderScale: fixedScale ? rsParam : 1,
    dynamicRes: !fixedScale && params.get('dynres') !== '0',
    targetFps: isMobile ? 30 : 60,
  };
}
