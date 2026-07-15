export default function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Lens ring */}
      <circle
        cx="16"
        cy="16"
        r="11"
        stroke="url(#replyraGold)"
        strokeWidth="2.5"
      />
      {/* Lens glass — lapis */}
      <circle cx="16" cy="16" r="8" fill="url(#replyraLapis)" fillOpacity="0.85" />
      {/* Highlight glint */}
      <circle cx="13" cy="13" r="2.5" fill="#fbe4a6" fillOpacity="0.7" />
      {/* Handle */}
      <line
        x1="24"
        y1="24"
        x2="34"
        y2="34"
        stroke="url(#replyraGold)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <defs>
        <linearGradient id="replyraGold" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F2C661" />
          <stop offset="1" stopColor="#E8B14C" />
        </linearGradient>
        <linearGradient id="replyraLapis" x1="8" y1="8" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2D7DD2" />
          <stop offset="1" stopColor="#1B5EA8" />
        </linearGradient>
      </defs>
    </svg>
  );
}
