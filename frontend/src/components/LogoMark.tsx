/** The Mendsheet mark: a sheet cell with a tick. */
export function LogoMark() {
  return (
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 28 28" fill="none" className="shrink-0">
      <rect x="1.5" y="1.5" width="25" height="25" rx="4" fill="var(--card)" stroke="currentColor" strokeWidth="2" />
      <path d="M1.5 10h25M10 1.5v25" stroke="currentColor" strokeWidth="2" />
      <path d="M14 17l3 3 6-7" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
