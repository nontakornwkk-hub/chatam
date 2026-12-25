/** ภาพแทนเมนูที่ยังไม่มีรูป แก้วสำหรับเครื่องดื่ม กล่องสำหรับของทอด */
export function MenuArt({ drink, className = '', tint: [cup, lid] = ['#E8772E', '#5A3A22'] }: { drink: boolean; className?: string; /** สีแก้วและฝา */ tint?: readonly [string, string] }) {
  return (
    <svg aria-hidden viewBox="0 0 100 112" className={className}>
      <ellipse cx="50" cy="106" rx="28" ry="4" fill="#000" opacity=".12" />
      {drink ? (
        <>
          <path d="M20 24h60l-7 80H27z" fill={cup} />
          <rect x="29" y="32" width="6" height="56" rx="3" fill="#fff" opacity=".28" />
          <circle cx="50" cy="61" r="11.5" fill="none" stroke="#fff" strokeWidth="3" opacity=".92" />
          <path d="M46 66v-5a5 5 0 0 1 5-5h3v5a5 5 0 0 1-5 5z" fill="#fff" opacity=".92" />
          <rect x="14" y="18" width="72" height="9" rx="4.5" fill={lid} />
          <path d="M21 20v-3a12 12 0 0 1 12-12h34a12 12 0 0 1 12 12v3z" fill={lid} />
        </>
      ) : (
        <>
          <rect x="30" y="24" width="8" height="40" rx="3" fill="#F4C542" transform="rotate(-10 34 44)" />
          <rect x="40" y="16" width="8" height="46" rx="3" fill="#F7D265" transform="rotate(-3 44 39)" />
          <rect x="50" y="20" width="8" height="42" rx="3" fill="#F4C542" transform="rotate(4 54 41)" />
          <rect x="60" y="26" width="8" height="38" rx="3" fill="#F7D265" transform="rotate(11 64 45)" />
          <path d="M20 46h60l-7 58H27z" fill="#E35D4F" />
          <circle cx="50" cy="74" r="10.5" fill="none" stroke="#fff" strokeWidth="3" opacity=".92" />
        </>
      )}
    </svg>
  );
}
