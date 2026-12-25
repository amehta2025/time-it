import type { ComponentProps } from 'react'
import './kit.css'

export interface ButtonProps extends ComponentProps<'button'> {
  /** `link` is a word underlined in pen. `plain` is bare text or an icon. */
  look?: 'plain' | 'link'
}

/** A bare ink button, at least 44 px each way. */
export function Button({ look = 'plain', className, type = 'button', ...rest }: ButtonProps) {
  const classes = ['kit-button', look === 'link' && 'kit-link', className].filter(Boolean).join(' ')
  return <button type={type} className={classes} {...rest} />
}
