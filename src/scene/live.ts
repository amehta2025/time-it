/** Values that change every frame, shared by the parts of the scene. */
export const live = {
  /** 0 is a flat page, 1 is a 3D field. */
  rise: 0,
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
