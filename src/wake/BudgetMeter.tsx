import { useEffect, useRef, useState } from 'react'

/*
 * Under budget: what the build cost against the $500 it was given, as a meter
 * that fills when the card comes into view, a stamp, and a burst of confetti
 * in the site's colours (still, under reduced motion).
 */

const money = (n: number) => `$${n.toFixed(2)}`
const CONFETTI = ['var(--orange)', 'var(--green)', 'var(--cobalt)', 'var(--pink)', 'var(--lavender)', '#f5c542']

export default function BudgetMeter({ spent, budget }: { spent: number; budget: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setSeen(true)
        io.disconnect()
      }
    }, { threshold: 0.6 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const share = Math.min(1, spent / budget)
  const left = budget - spent
  return (
    <div ref={ref} className={`wk-under ${seen ? 'is-seen' : ''}`} role="img" aria-label={`Spent ${money(spent)} of a $${budget} budget: ${money(left)} under.`}>
      <div className="wk-under__head">
        <p className="wk-under__stamp" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22">
            <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="8.5" cy="10" r="1.3" fill="currentColor" />
            <circle cx="15.5" cy="10" r="1.3" fill="currentColor" />
            <path d="M7.5 14.2c1.1 1.8 2.7 2.7 4.5 2.7s3.4-.9 4.5-2.7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Under budget
        </p>
        <p className="wk-under__spare"><b>{money(left)}</b> to spare</p>
        <span className="wk-under__confetti" aria-hidden="true">
          {Array.from({ length: 18 }, (_, i) => (
            <i
              key={i}
              style={{
                '--a': `${(i / 18) * 360 + (i % 3) * 7}deg`,
                '--d': `${2.6 + (i % 4) * 0.9}rem`,
                '--c': CONFETTI[i % CONFETTI.length],
                '--r': `${(i % 5) * 70}deg`,
                animationDelay: `${(i % 6) * 25}ms`,
              } as React.CSSProperties}
            />
          ))}
        </span>
      </div>
      <div className="wk-under__track">
        <span className="wk-under__fill" style={{ '--s': share } as React.CSSProperties} />
        <span className="wk-under__cap" />
      </div>
      <div className="wk-under__scale">
        <span>$0</span>
        <span>Budget ${budget}</span>
      </div>
    </div>
  )
}
