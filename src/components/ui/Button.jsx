// The app's buttons in one place: four looks, three heights, all pills.
//   primary    Royal Signal blue, the one main action on a screen
//   secondary  outlined, the other choices next to it
//   ghost      text only, low-key actions (Cancel in a toolbar, Close)
//   danger     red, for the confirm step of something that can't be undone
// sm 32px (dense rows), md 40px (default, phone tap target), lg 48px.
import { forwardRef } from 'react'

const VARIANT = {
  primary: 'btn-primary',
  secondary: 'border border-line2 bg-panel text-ink2 hover:bg-hoverbg',
  ghost: 'text-muted hover:bg-hoverbg hover:text-[color:var(--text)]',
  danger: 'bg-neg-ink text-white hover:brightness-95',
}
const SIZE = {
  sm: 'min-h-[32px] px-3 text-body',
  md: 'min-h-[40px] px-4 text-body',
  lg: 'min-h-[48px] px-5 text-ui',
}
const BASE =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-[color,background-color,border-color,transform] duration-fast ease-out active:enabled:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'

export const buttonClass = ({ variant = 'primary', size = 'md', block = false } = {}) =>
  `${BASE} ${VARIANT[variant]} ${SIZE[size]}${block ? ' w-full' : ''}`

const Button = forwardRef(function Button({ variant, size, block, className = '', type = 'button', ...props }, ref) {
  return <button ref={ref} type={type} className={`${buttonClass({ variant, size, block })} ${className}`} {...props} />
})

export default Button
