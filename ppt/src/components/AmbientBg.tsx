/** Slowly drifting colour orbs behind slide content (CSS-only, compositor friendly). */
export function AmbientBg() {
  return (
    <div className="ambient" aria-hidden>
      <i className="orb orb-a" />
      <i className="orb orb-b" />
      <i className="orb orb-c" />
    </div>
  )
}
