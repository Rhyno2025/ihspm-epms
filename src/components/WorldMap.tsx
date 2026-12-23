import world from "@svg-maps/world";

export type MapMarker = { name: string; code: string; units: number; lat: number; lng: number; flag: string };

const COORDS: Record<string, { lat: number; lng: number; flag: string }> = {
  ZA: { lat: -29, lng: 24.5, flag: "🇿🇦" },
  BW: { lat: -22.3, lng: 24.7, flag: "🇧🇼" },
  NA: { lat: -22.6, lng: 17.1, flag: "🇳🇦" },
  SA: { lat: 23.9, lng: 45.1, flag: "🇸🇦" },
  KE: { lat: -0.2, lng: 37.9, flag: "🇰🇪" },
  NG: { lat: 9.1, lng: 8.7, flag: "🇳🇬" },
  GB: { lat: 54, lng: -2, flag: "🇬🇧" },
};

export function coordsFor(code: string) {
  return COORDS[code?.toUpperCase()] || { lat: 0, lng: 20, flag: "🌍" };
}

/** Simplified equirectangular projection onto the 1010 x 666 map viewBox. */
function project(lat: number, lng: number) {
  return { x: ((lng + 180) / 360) * 1010, y: ((90 - lat) / 180) * 666 };
}

export function WorldMapChart({ markers }: { markers: MapMarker[] }) {
  return (
    <div className="relative w-full">
      <svg viewBox={world.viewBox} className="h-auto w-full" role="img" aria-label="IHSPM portfolio map">
        <g>
          {(world.locations as { id: string; path: string }[]).map(l => (
            <path key={l.id} d={l.path} fill="#cfdcec" stroke="#ffffff" strokeWidth="0.4" />
          ))}
        </g>
      </svg>
      {markers.map((m, i) => {
        const p = project(m.lat, m.lng);
        const left = Math.min(Math.max((p.x / 1010) * 100, 6), 80);
        const top = Math.min(Math.max((p.y / 666) * 100, 4), 78);
        const shift = i % 3;
        return (
          <div key={m.code + i} className="pointer-events-none absolute" style={{ left: `${left}%`, top: `${top}%` }}>
            <span className="absolute -left-[7px] -top-[7px] block h-3.5 w-3.5 rounded-full border-2 border-white bg-[#d62027] shadow-md" />
            <div className={`absolute flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] shadow-lg ${shift === 1 ? "-left-24 -top-12" : shift === 2 ? "left-3 top-3" : "left-3 -top-5"}`}>
              <span className="text-[14px] leading-none">{m.flag}</span>
              <span className="leading-tight">
                <span className="block font-bold text-[#0b2a5b]">{m.name}</span>
                <span className="block text-[10.5px] font-medium text-slate-500">{m.units.toLocaleString()} Units</span>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
