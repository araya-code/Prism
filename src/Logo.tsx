const artwork = `${import.meta.env.BASE_URL}prism-logo.svg`

export function Logo({ wide = false }: { wide?: boolean }) {
  return (
    <svg viewBox={wide ? '-12 -2 72 52' : '0 0 48 48'} aria-hidden="true" focusable="false">
      <image href={artwork} width={48} height={48} />
    </svg>
  )
}
