import type { ComponentProps } from 'react'
import './kit.css'

export interface BottomPanelProps extends ComponentProps<'section'> {
  /** Names the panel for screen readers. */
  label: string
  /** Height in pixels. */
  height: number
}

/**
 * A strip of paper along the bottom of the screen. It takes a ref and a style, so a caller can animate it
 * (for example with `motion.create(BottomPanel)`) without the kit depending on an animation library.
 */
export function BottomPanel({ label, height, className, style, children, ...rest }: BottomPanelProps) {
  return (
    <section className={className ? `kit-panel ${className}` : 'kit-panel'} style={{ height, ...style }} aria-label={label} {...rest}>
      <svg className="kit-panel-edge" viewBox="0 0 400 6" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 3.4C40 2.2 78 3.9 121 3.1S214 2 262 3.3s92 .9 138-.4" />
      </svg>
      {children}
    </section>
  )
}
