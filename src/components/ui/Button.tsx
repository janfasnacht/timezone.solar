/**
 * Everything that can be pressed is made of these, and lint rejects a plain
 * `<button>` or `<a>` elsewhere. `touch-target` (index.css) widens the area a
 * finger can hit to 44 px without changing how the control looks. Controls
 * closer together than that also need `pointer-coarse:` sizes of their own, or
 * their areas overlap; `npm run touch:check` finds those.
 */
const TARGET = 'touch-target cursor-pointer disabled:cursor-default'

const join = (own: string, className?: string) => (className ? `${own} ${className}` : own)

export function Button({ className, ...props }: React.ComponentProps<'button'>) {
  return <button type="button" className={join(TARGET, className)} {...props} />
}

/** One step of a pill, such as the time control: packed on a desktop, a finger apart on touch. */
export function StepButton({ className, ...props }: React.ComponentProps<'button'>) {
  return (
    <Button
      className={join(
        'flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-muted pointer-coarse:h-11 pointer-coarse:w-11',
        className
      )}
      {...props}
    />
  )
}

/** A link that stands on its own, like a menu row. */
export function ActionLink({ className, ...props }: React.ComponentProps<'a'>) {
  return <a className={join(TARGET, className)} {...props} />
}

/** A link inside a sentence, the one thing that may be smaller: the line height decides. */
export function TextLink(props: Omit<React.ComponentProps<'a'>, 'className'>) {
  return <a target="_blank" rel="noopener noreferrer" className="text-accent/70 hover:text-accent" {...props} />
}
