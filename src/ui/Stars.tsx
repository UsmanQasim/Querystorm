/** Zero to three stars for a challenge; the label is what screen readers hear. */
export function Stars({ n, size = 'md', pop = false }: { n: number; size?: 'sm' | 'md' | 'lg'; pop?: boolean }) {
  return (
    <span className={`stars stars-${size} ${pop ? 'pop' : ''}`} role="img" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <span key={i} aria-hidden className={i < n ? 'on' : ''} style={pop ? { animationDelay: `${0.15 + i * 0.22}s` } : undefined}>{i < n ? '★' : '☆'}</span>
      ))}
    </span>
  )
}
