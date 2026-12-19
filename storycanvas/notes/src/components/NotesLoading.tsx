export default function NotesLoading({ board = false }: { board?: boolean }) {
  return <div className="notes-opening" role="status" aria-live="polite">
    <svg viewBox="0 0 212 150" width="212" height="150" aria-hidden="true">
      <g className="no-slip" transform="rotate(-14 87 82)">
        <rect x="31" y="40" width="96" height="85" rx="7" fill="#a1d9c8" stroke="#376d72" strokeWidth="2"/>
        <path d="M44 97l13-19 9 9 19-29 23 39Z" fill="#448b87"/>
        <circle cx="53" cy="59" r="7" fill="#fff3b5"/>
      </g>
      <g transform="rotate(7 117 76)">
        <rect x="73" y="28" width="98" height="101" rx="7" fill="#30559a" opacity=".15"/>
        <rect x="73" y="23" width="98" height="101" rx="7" fill="#fff8de" stroke="#a47939" strokeWidth="2"/>
        <path d="M89 52h51M89 66h62M89 80h37" fill="none" stroke="#c4ae85" strokeWidth="4" strokeLinecap="round"/>
        <path className="no-ink" d="M88 103q13-26 20-8t24-1q5-5 12 0" pathLength="1" fill="none" stroke="#335b9f" strokeWidth="3" strokeLinecap="round"/>
        <path d="M114 27v11" stroke="#80563a" strokeWidth="3"/>
        <circle cx="114" cy="25" r="9" fill="#e98174" stroke="#ac5049" strokeWidth="2"/>
        <circle cx="111" cy="22" r="3" fill="#ffcfb8"/>
      </g>
      <g className="no-pencil"><g transform="translate(85 100) rotate(36)" stroke="#694d43" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M0 0l-7-16v-54h14v54Z" fill="#ffcc62"/>
        <path d="M0 0l-7-16H7Z" fill="#ffedc1"/><path d="M0 0l-2-5h4Z" fill="#233957"/>
        <path d="M-7-66v-7q0-4 4-4h6q4 0 4 4v7Z" fill="#f49593"/>
        <path d="M-7-66H7v7H-7Z" fill="#8caad3"/><path d="M0-59v43" stroke="#c48839"/>
      </g></g>
      <path className="no-glint" fill="#efaf32" d="M41 9q2 13 13 15-11 2-13 14-2-12-13-14 11-2 13-15M184 98q1 10 10 12-9 2-10 11-2-9-11-11 9-2 11-12"/>
    </svg>
    <p>{board ? "Opening your board…" : "Opening your notes…"}</p>
  </div>;
}
