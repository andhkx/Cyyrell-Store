export default function HeartOutlineLoader({
  size = 72,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={`heart-loader ${className}`}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      aria-label="Memuat"
      role="status"
    >
      <defs>
        <linearGradient id="heartGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#eea1cd" />
          <stop offset="55%" stopColor="#e68bbe" />
          <stop offset="100%" stopColor="#c76ba3" />
        </linearGradient>
      </defs>
      <path
        d="M60 102 C26 78 12 60 12 42 C12 27 23 16 38 16 C47 16 55 21 60 29 C65 21 73 16 82 16 C97 16 108 27 108 42 C108 60 94 78 60 102 Z"
        stroke="url(#heartGrad)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
