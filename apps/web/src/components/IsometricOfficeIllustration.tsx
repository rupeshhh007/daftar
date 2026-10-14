import React from "react";

interface IsometricOfficeIllustrationProps {
  className?: string;
  onExploreOffice?: () => void;
}

export const IsometricOfficeIllustration: React.FC<IsometricOfficeIllustrationProps> = ({
  className = "",
  onExploreOffice,
}) => {
  return (
    <div className={`relative select-none w-full min-w-0 max-w-full ${className}`}>
      {/* Outer wrapper with clean border and subtle neo shadow */}
      <div className="relative rounded-lg overflow-hidden border-2 border-[#0e1017] bg-[#1a1c23] shadow-neo-lg group w-full min-w-0 max-w-full">
        <svg
          viewBox="0 0 700 520"
          className="w-full h-auto block pixelated max-w-full"
          style={{ shapeRendering: "crispEdges" }}
          aria-label="Daftar Isometric Pixel Art Office"
        >
          {/* Deep dark ambient background */}
          <rect width="700" height="520" fill="#14161f" />

          {/* Isometric room floor & walls */}
          {/* Back Left Wall */}
          <polygon
            points="350,110 50,260 50,400 350,250"
            fill="#232734"
            stroke="#0e1017"
            strokeWidth="2"
          />
          {/* Back Right Wall */}
          <polygon
            points="350,110 650,260 650,400 350,250"
            fill="#1c1f2b"
            stroke="#0e1017"
            strokeWidth="2"
          />

          {/* Wooden Isometric Floor */}
          <polygon
            points="350,250 50,400 350,550 650,400"
            fill="#b87a4b"
            stroke="#0e1017"
            strokeWidth="2"
          />

          {/* Floor Planks (Isometric grid lines) */}
          <g stroke="#965f35" strokeWidth="1" opacity="0.6">
            <line x1="110" y1="370" x2="410" y2="520" />
            <line x1="170" y1="340" x2="470" y2="490" />
            <line x1="230" y1="310" x2="530" y2="460" />
            <line x1="290" y1="280" x2="590" y2="430" />
            
            <line x1="410" y1="280" x2="110" y2="430" />
            <line x1="470" y1="310" x2="170" y2="460" />
            <line x1="530" y1="340" x2="230" y2="490" />
            <line x1="590" y1="370" x2="290" y2="520" />
          </g>

          {/* Central Persian Area Rug */}
          <polygon
            points="350,300 200,375 350,450 500,375"
            fill="#882d2d"
            stroke="#d4a373"
            strokeWidth="2"
          />
          <polygon
            points="350,312 218,375 350,438 482,375"
            fill="#6d2323"
            stroke="#fef08a"
            strokeWidth="1"
            strokeDasharray="4 2"
          />

          {/* North Wall: Illuminated "daftar." Sign */}
          <g transform="translate(300, 140)">
            <rect x="0" y="0" width="100" height="32" rx="3" fill="#2d1d14" stroke="#d2f832" strokeWidth="1.5" />
            {/* Glow beneath sign */}
            <ellipse cx="50" cy="38" rx="42" ry="8" fill="#d2f832" opacity="0.18" />
            <text
              x="50"
              y="22"
              fill="#d2f832"
              fontFamily="Inter, sans-serif"
              fontWeight="900"
              fontSize="16"
              textAnchor="middle"
              letterSpacing="1"
            >
              daftar.
            </text>
          </g>

          {/* North Wall: Whiteboard */}
          <g transform="translate(130, 185) skewY(26)">
            <rect x="0" y="0" width="75" height="48" fill="#f8fafc" stroke="#334155" strokeWidth="2" />
            <rect x="4" y="4" width="67" height="40" fill="#ffffff" />
            {/* Stickies & Plan */}
            <text x="8" y="14" fill="#0f172a" fontSize="6" fontFamily="Inter, sans-serif" fontWeight="bold">IDEAS</text>
            <text x="8" y="21" fill="#0f172a" fontSize="6" fontFamily="Inter, sans-serif" fontWeight="bold">PLANS</text>
            <text x="8" y="28" fill="#0f172a" fontSize="6" fontFamily="Inter, sans-serif" fontWeight="bold">CODE</text>
            <text x="8" y="35" fill="#0284c7" fontSize="5" fontFamily="Inter, sans-serif" fontWeight="bold">DEPLOY</text>
            {/* Sticky Notes */}
            <rect x="36" y="8" width="8" height="8" fill="#facc15" />
            <rect x="46" y="8" width="8" height="8" fill="#f43f5e" />
            <rect x="36" y="18" width="8" height="8" fill="#38bdf8" />
            <rect x="46" y="18" width="8" height="8" fill="#4ade80" />
            {/* Drawn Cat Face */}
            <circle cx="60" cy="34" r="5" fill="none" stroke="#64748b" strokeWidth="1" />
            <polygon points="56,30 58,27 60,30" fill="#64748b" />
            <polygon points="60,30 62,27 64,30" fill="#64748b" />
          </g>

          {/* North Wall: Teal Velvet Couch / Sofa with Sleeping Cat */}
          <g transform="translate(230, 215)">
            {/* Couch base */}
            <polygon points="0,20 60,0 90,15 30,35" fill="#0e4e5e" stroke="#08333e" strokeWidth="1.5" />
            {/* Couch backrest */}
            <polygon points="0,5 60,-15 60,0 0,20" fill="#15677b" />
            <polygon points="60,-15 90,0 90,15 60,0" fill="#115465" />
            {/* Cushions */}
            <rect x="25" y="12" width="10" height="10" fill="#facc15" transform="rotate(15)" />
            {/* Sleeping Cat Curled on Sofa */}
            <ellipse cx="60" cy="12" rx="9" ry="6" fill="#ea580c" />
            <ellipse cx="56" cy="10" rx="4" ry="4" fill="#ffffff" />
            <polygon points="53,7 55,4 57,7" fill="#ea580c" />
            <polygon points="57,7 59,4 61,7" fill="#ea580c" />
          </g>

          {/* East Wall: Sunset City Window */}
          <g transform="translate(540, 240) skewY(-26)">
            {/* Window Frame */}
            <rect x="0" y="0" width="70" height="55" fill="#0f172a" stroke="#d97706" strokeWidth="2" />
            {/* Sunset Sky Gradient */}
            <rect x="3" y="3" width="64" height="49" fill="#f97316" />
            <rect x="3" y="3" width="64" height="24" fill="#fb923c" />
            <rect x="3" y="3" width="64" height="12" fill="#fdba74" />
            {/* City Skyscrapers Silhouettes */}
            <rect x="8" y="24" width="12" height="28" fill="#431407" />
            <rect x="22" y="16" width="14" height="36" fill="#290d04" />
            <rect x="38" y="20" width="12" height="32" fill="#431407" />
            <rect x="52" y="28" width="10" height="24" fill="#290d04" />
            {/* Window panes */}
            <line x1="35" y1="3" x2="35" y2="52" stroke="#0f172a" strokeWidth="2" />
            <line x1="3" y1="28" x2="67" y2="28" stroke="#0f172a" strokeWidth="2" />
          </g>

          {/* East Wall: Neon Sign "MAKE IDEAS REAL." */}
          <g transform="translate(450, 190) skewY(-26)">
            <rect x="0" y="0" width="65" height="32" fill="#18181b" stroke="#f59e0b" strokeWidth="1.5" />
            <text x="32" y="14" fill="#fbbf24" fontSize="6.5" fontFamily="Inter, sans-serif" fontWeight="900" textAnchor="middle">MAKE</text>
            <text x="32" y="21" fill="#fbbf24" fontSize="6.5" fontFamily="Inter, sans-serif" fontWeight="900" textAnchor="middle">IDEAS</text>
            <text x="32" y="28" fill="#d2f832" fontSize="6.5" fontFamily="Inter, sans-serif" fontWeight="900" textAnchor="middle">REAL.</text>
          </g>

          {/* Bookshelves & Plants along North-West Wall */}
          <g transform="translate(90, 280)">
            <rect x="0" y="0" width="28" height="46" fill="#3e2723" stroke="#1b0000" strokeWidth="1" />
            {/* Books on shelf */}
            <rect x="4" y="8" width="4" height="12" fill="#ef4444" />
            <rect x="9" y="6" width="5" height="14" fill="#3b82f6" />
            <rect x="15" y="10" width="4" height="10" fill="#eab308" />
            <rect x="20" y="7" width="5" height="13" fill="#10b981" />
            {/* Potted Monstera Plant */}
            <rect x="6" y="32" width="14" height="12" fill="#b45309" rx="1" />
            <circle cx="8" cy="28" r="6" fill="#15803d" />
            <circle cx="16" cy="26" r="7" fill="#16a34a" />
            <circle cx="22" cy="29" r="5" fill="#22c55e" />
          </g>

          {/* Central Conference Table */}
          <g transform="translate(350, 375)">
            {/* Table top (Isometric rounded diamond) */}
            <polygon
              points="0,-45 110,10 0,65 -110,10"
              fill="#c68a4c"
              stroke="#5c3818"
              strokeWidth="2"
            />
            {/* Table thickness */}
            <polygon
              points="-110,10 0,65 0,72 -110,17"
              fill="#8d5b2d"
            />
            <polygon
              points="0,65 110,10 110,17 0,72"
              fill="#6a4421"
            />

            {/* Architectural drawings & papers scattered on table */}
            <polygon points="-30,5 10,-15 35,-2 -5,18" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
            <polygon points="15,10 40,-2 60,8 35,20" fill="#fef08a" stroke="#ca8a04" strokeWidth="1" />

            {/* 4 Working Laptops with Glowing Screens */}
            {/* Top Laptop (Manager) */}
            <g transform="translate(-10, -28)">
              <rect x="0" y="0" width="16" height="10" fill="#334155" />
              <rect x="1" y="1" width="14" height="8" fill="#38bdf8" />
            </g>
            {/* Left Laptop (PM) */}
            <g transform="translate(-65, 0)">
              <rect x="0" y="0" width="14" height="10" fill="#334155" />
              <rect x="1" y="1" width="12" height="8" fill="#d2f832" />
            </g>
            {/* Right Laptop (Engineer) */}
            <g transform="translate(50, 0)">
              <rect x="0" y="0" width="16" height="11" fill="#334155" />
              <rect x="1" y="1" width="14" height="9" fill="#60a5fa" />
            </g>
            {/* Bottom Laptop (Reviewer) */}
            <g transform="translate(-8, 30)">
              <rect x="0" y="0" width="16" height="10" fill="#334155" />
              <rect x="1" y="1" width="14" height="8" fill="#c084fc" />
            </g>

            {/* Coffee Mugs */}
            <circle cx="20" cy="5" r="3.5" fill="#ffffff" stroke="#94a3b8" strokeWidth="1" />
            <circle cx="-25" cy="-8" r="3.5" fill="#f43f5e" stroke="#881337" strokeWidth="1" />
          </g>

          {/* Agents Seated at the Table */}
          {/* 1. Manager (North / Top head, facing south) */}
          <g transform="translate(332, 290)">
            {/* Chair back */}
            <rect x="4" y="0" width="28" height="24" rx="4" fill="#1e293b" />
            {/* Body */}
            <rect x="8" y="18" width="20" height="22" fill="#0f172a" />
            {/* Head & Face */}
            <rect x="10" y="6" width="16" height="14" fill="#fed7aa" />
            {/* Black Beard & Hair */}
            <rect x="8" y="2" width="20" height="7" fill="#09090b" />
            <rect x="10" y="14" width="16" height="6" fill="#09090b" />
            {/* Eyes */}
            <rect x="12" y="10" width="3" height="2" fill="#ffffff" />
            <rect x="13" y="10" width="2" height="2" fill="#000000" />
            <rect x="19" y="10" width="3" height="2" fill="#ffffff" />
            <rect x="20" y="10" width="2" height="2" fill="#000000" />
          </g>

          {/* 2. Product Manager (West / Left side, facing east) */}
          <g transform="translate(245, 345)">
            <rect x="0" y="0" width="24" height="26" rx="4" fill="#1e293b" />
            {/* Body in Green Sweater */}
            <rect x="6" y="18" width="18" height="20" fill="#166534" />
            {/* White collar */}
            <polygon points="12,18 15,22 18,18" fill="#ffffff" />
            {/* Head & Glasses */}
            <rect x="7" y="6" width="16" height="13" fill="#fed7aa" />
            <rect x="6" y="2" width="18" height="6" fill="#78350f" />
            {/* Eyeglasses */}
            <rect x="9" y="10" width="5" height="3" fill="none" stroke="#0f172a" strokeWidth="1.5" />
            <rect x="16" y="10" width="5" height="3" fill="none" stroke="#0f172a" strokeWidth="1.5" />
          </g>

          {/* 3. Engineer (East / Right side, facing west) */}
          <g transform="translate(425, 345)">
            <rect x="8" y="0" width="24" height="26" rx="4" fill="#1e293b" />
            {/* Body */}
            <rect x="8" y="18" width="20" height="20" fill="#18181b" />
            {/* Head */}
            <rect x="9" y="6" width="16" height="13" fill="#fed7aa" />
            {/* Green Baseball Cap */}
            <rect x="7" y="2" width="20" height="6" fill="#22c55e" />
            <rect x="5" y="6" width="8" height="2" fill="#16a34a" />
            {/* Blue Headphones */}
            <rect x="6" y="8" width="3" height="7" fill="#2563eb" />
            <rect x="23" y="8" width="3" height="7" fill="#2563eb" />
            <path d="M 8 3 Q 16 0 24 3" stroke="#1d4ed8" strokeWidth="2" fill="none" />
          </g>

          {/* 4. Reviewer (South / Bottom head, facing north) */}
          <g transform="translate(332, 420)">
            <rect x="4" y="15" width="28" height="20" rx="4" fill="#1e293b" />
            {/* Purple Sweater Body */}
            <rect x="8" y="6" width="20" height="22" fill="#581c87" />
            {/* Head from behind / 3/4 */}
            <rect x="10" y="-4" width="16" height="14" fill="#fed7aa" />
            {/* Dark Hair Bob */}
            <rect x="8" y="-7" width="20" height="13" fill="#1e1b4b" />
            <rect x="8" y="2" width="5" height="8" fill="#1e1b4b" />
            <rect x="23" y="2" width="5" height="8" fill="#1e1b4b" />
          </g>

          {/* Foreground Desk with Dual Monitors & Dev (Foreground Details) */}
          <g transform="translate(490, 410)">
            {/* Modern Workstation Desk */}
            <polygon points="0,0 80,40 40,60 -40,20" fill="#334155" stroke="#1e293b" strokeWidth="1.5" />
            {/* Dual monitors */}
            <rect x="10" y="-18" width="28" height="20" rx="1" fill="#020617" stroke="#475569" strokeWidth="1.5" />
            <rect x="12" y="-16" width="24" height="16" fill="#0284c7" />
            {/* Vertical monitor */}
            <rect x="42" y="-24" width="16" height="26" rx="1" fill="#020617" stroke="#475569" strokeWidth="1.5" />
            <rect x="44" y="-22" width="12" height="22" fill="#10b981" />
            {/* Keyboard & Mouse */}
            <rect x="20" y="10" width="18" height="6" fill="#09090b" rx="1" />
            <circle cx="44" cy="13" r="2.5" fill="#09090b" />
          </g>

          {/* Foreground Potted Ficus Tree */}
          <g transform="translate(450, 450)">
            <rect x="8" y="20" width="16" height="16" rx="2" fill="#b45309" stroke="#78350f" strokeWidth="1.5" />
            <circle cx="16" cy="12" r="14" fill="#166534" />
            <circle cx="10" cy="16" r="10" fill="#15803d" />
            <circle cx="22" cy="15" r="11" fill="#14532d" />
            <circle cx="16" cy="5" r="9" fill="#22c55e" />
          </g>

          {/* Foreground Sleeping Puppy on Pet Rug with Bone */}
          <g transform="translate(230, 450)">
            <ellipse cx="20" cy="18" rx="24" ry="12" fill="#78350f" stroke="#451a03" strokeWidth="1" />
            {/* Puppy */}
            <ellipse cx="20" cy="15" rx="12" ry="8" fill="#d97706" />
            <ellipse cx="14" cy="11" rx="6" ry="6" fill="#ffffff" />
            <ellipse cx="28" cy="17" rx="3" ry="3" fill="#ffffff" />
            {/* Bone */}
            <rect x="36" y="15" width="8" height="3" fill="#ffffff" rx="1" />
            <circle cx="36" cy="15" r="2" fill="#ffffff" />
            <circle cx="36" cy="18" r="2" fill="#ffffff" />
            <circle cx="44" cy="15" r="2" fill="#ffffff" />
            <circle cx="44" cy="18" r="2" fill="#ffffff" />
          </g>
        </svg>

        {/* Angled Yellow Post-it Sticky Note at Bottom Right (Exact match to Reference 01!) */}
        <div className="absolute bottom-4 right-4 z-20 transform rotate-3 hover:rotate-0 transition-transform">
          <div className="bg-[#d2f832] text-[#0e1017] p-3 border-2 border-[#0e1017] shadow-neo font-mono text-[11px] font-black uppercase tracking-wider leading-tight text-center">
            <div>YOUR</div>
            <div>AI OFFICE</div>
            <div>IN MOTION.</div>
            <div className="w-6 h-0.5 bg-[#0e1017] mx-auto mt-1" />
          </div>
        </div>

        {/* Top Floating Badge: Illustrative Living Office Preview */}
        <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
          <span className="px-2.5 py-1 text-[10px] font-mono font-bold tracking-wider rounded bg-black/80 text-[#d2f832] border border-[#d2f832]/40 backdrop-blur-md flex items-center gap-1.5 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-[#d2f832] animate-pulse" />
            <span>ILLUSTRATIVE OFFICE PREVIEW</span>
          </span>
        </div>

        {/* Explore Button overlay when hovered */}
        {onExploreOffice && (
          <div className="absolute bottom-4 left-4 z-20">
            <button
              type="button"
              onClick={onExploreOffice}
              className="btn-neo bg-white/95 text-[#0e1017] text-xs px-3.5 py-1.5 font-bold uppercase tracking-wider backdrop-blur-md flex items-center gap-1.5 shadow-neo-sm"
            >
              <span>Full Screen Office ↗</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
