export default function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Speech bubble */}
      <path
        d="M8 6.5h24a3.5 3.5 0 0 1 3.5 3.5v16a3.5 3.5 0 0 1-3.5 3.5H15l-6.8 5.8c-1 .86-2.7.15-2.7-1.2V10A3.5 3.5 0 0 1 8 6.5Z"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* Reply arrow */}
      <path
        d="M27 13.5v2.3a4 4 0 0 1-4 4h-8.5"
        stroke="var(--color-gold)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="m18 16-3.8 3.8L18 23.6"
        stroke="var(--color-gold)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
