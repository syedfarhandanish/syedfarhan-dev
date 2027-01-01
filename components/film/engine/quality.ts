export interface Quality {
  /** Phones and modest laptops: fewer particles, smaller terrain, no MSAA. */
  low: boolean;
  /** Upper limit for device pixel ratio. */
  maxPixelRatio: number;
  /** MSAA samples. Without them a light edge blur is applied in the last pass. */
  samples: number;
  terrain: number;
  shadow: number;
  /** Anisotropic filtering: cheap on a real GPU, costly on a shared one. */
  sharpness: number;
}

/** Integrated graphics handle the scene well at a slightly lower resolution. */
function isIntegrated(gl: WebGL2RenderingContext | WebGLRenderingContext) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  return /intel|radeon(\(tm\))? graphics|vega \d+ graphics/i.test(name) && !/arc/i.test(name);
}

export function detectQuality(gl: WebGL2RenderingContext | WebGLRenderingContext): Quality {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 620;
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  if ((coarse && small) || weak) return { low: true, maxPixelRatio: 1.5, samples: 0, terrain: 170, shadow: 1024, sharpness: 2 };
  if (isIntegrated(gl)) return { low: false, maxPixelRatio: 1, samples: 0, terrain: 230, shadow: 1024, sharpness: 2 };
  return { low: false, maxPixelRatio: 1.75, samples: 4, terrain: 320, shadow: 2048, sharpness: 8 };
}
