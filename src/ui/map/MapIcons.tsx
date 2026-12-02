import type { NodeType, SectorNumber, TerrainType } from '../../types';

interface IconProps {
  className?: string;
}

/**
 * Skirmish: NATO-inspired hostile contact diamond with crossed rifles / targeting notch.
 */
export function SkirmishMapIcon({ className = 'h-7 w-7' }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
      <path
        d="M18 3L33 18L18 33L3 18L18 3Z"
        fill="#e5d5b7"
        fillOpacity="0.88"
        stroke="#272018"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M18 7.5L28.5 18L18 28.5L7.5 18L18 7.5Z"
        stroke="#8c2d19"
        strokeWidth="1.2"
        strokeDasharray="2 1.5"
      />
      <path
        d="M12.5 23.5L23.5 12.5M12.5 12.5L23.5 23.5"
        stroke="#272018"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <path
        d="M20.5 11.5L24.5 11.5L24.5 15.5M15.5 11.5L11.5 11.5L11.5 15.5"
        stroke="#8c2d19"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="18" r="2.2" fill="#8c2d19" />
    </svg>
  );
}

/**
 * Elite: Heavy fortified armored skull-crest inside double hazard diamond.
 */
export function EliteMapIcon({ className = 'h-7 w-7' }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
      <path
        d="M18 2.5L33.5 18L18 33.5L2.5 18L18 2.5Z"
        fill="#3a1915"
        stroke="#1b1410"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M18 6L30 18L18 30L6 18L18 6Z"
        stroke="#e58a3c"
        strokeWidth="1.3"
      />
      {/* Horned iron helmet / war-skull */}
      <path
        d="M10.5 11.5L13.5 14M25.5 11.5L22.5 14"
        stroke="#f2c063"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M12.5 17.5C12.5 14.2 14.9 12 18 12C21.1 12 23.5 14.2 23.5 17.5C23.5 19.6 22.3 21.1 21 21.8V24.5H15V21.8C13.7 21.1 12.5 19.6 12.5 17.5Z"
        fill="#e7d6b9"
        stroke="#1b1410"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="15.8" cy="17.3" r="1.4" fill="#8c1d18" />
      <circle cx="20.2" cy="17.3" r="1.4" fill="#8c1d18" />
      <path d="M16.5 22.3V24.5M19.5 22.3V24.5" stroke="#1b1410" strokeWidth="1.3" />
    </svg>
  );
}

/**
 * Settlement: Fortified desert depot / supply outpost rectangle stencil.
 */
export function SettlementMapIcon({ className = 'h-7 w-7' }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
      <rect
        x="4"
        y="6"
        width="28"
        height="24"
        rx="2.5"
        fill="#e6d6b5"
        fillOpacity="0.92"
        stroke="#262018"
        strokeWidth="2.2"
      />
      {/* Watchtower & depot roof */}
      <path
        d="M8.5 24V15.5L18 10L27.5 15.5V24H8.5Z"
        fill="#9a6b2f"
        fillOpacity="0.32"
        stroke="#262018"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path d="M15 24V18.5H21V24" stroke="#262018" strokeWidth="1.8" />
      <path d="M18 10V7.5M15.5 8.5H20.5" stroke="#7c4a12" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="12" cy="18.5" r="1.2" fill="#262018" />
      <circle cx="24" cy="18.5" r="1.2" fill="#262018" />
    </svg>
  );
}

/**
 * Unknown: Recon sighting reticle with stenciled question mark.
 */
export function UnknownMapIcon({ className = 'h-7 w-7' }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
      <circle
        cx="18"
        cy="18"
        r="13.5"
        fill="#e3d3b4"
        fillOpacity="0.9"
        stroke="#262018"
        strokeWidth="2.1"
        strokeDasharray="5 2.2"
      />
      <path
        d="M18 2.5V6.5M18 29.5V33.5M2.5 18H6.5M29.5 18H33.5"
        stroke="#4b3a28"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M14.2 14.3C14.2 12.1 15.9 10.7 18.2 10.7C20.5 10.7 22 12 22 13.9C22 15.6 20.8 16.5 19.3 17.3C18.3 17.8 17.9 18.4 17.9 19.7V20.4"
        stroke="#262018"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="17.9" cy="24.2" r="1.7" fill="#7c2d12" />
    </svg>
  );
}

/**
 * Bivouac: Field repair & oasis camp chevron with wrench / flame mark.
 */
export function BivouacMapIcon({ className = 'h-7 w-7' }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
      <circle
        cx="18"
        cy="18"
        r="13.5"
        fill="#dce0c8"
        fillOpacity="0.92"
        stroke="#26331e"
        strokeWidth="2.2"
      />
      {/* Tactical field tent / shelter */}
      <path
        d="M8.5 24.5L18 10L27.5 24.5H8.5Z"
        fill="#50663d"
        fillOpacity="0.34"
        stroke="#26331e"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M18 10V24.5M14.8 24.5L18 19L21.2 24.5"
        stroke="#26331e"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Repair spark / lantern */}
      <circle cx="18" cy="7.2" r="1.6" fill="#a16207" />
    </svg>
  );
}

/**
 * Staging Outpost: League Convoy Command HQ anchor at bottom of operational chart.
 */
export function StagingOutpostIcon({ className = 'h-8 w-8' }: IconProps) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" aria-hidden="true">
      <polygon
        points="13,4 27,4 36,13 36,27 27,36 13,36 4,27 4,13"
        fill="#262018"
        stroke="#c28e3d"
        strokeWidth="2.2"
      />
      <polygon
        points="15,8 25,8 32,15 32,25 25,32 15,32 8,25 8,15"
        stroke="#f2c063"
        strokeWidth="1"
        strokeOpacity="0.55"
      />
      <path
        d="M20 11L22.4 16.4L28.2 17L23.8 20.9L25.1 26.7L20 23.6L14.9 26.7L16.2 20.9L11.8 17L17.6 16.4L20 11Z"
        fill="#f2c063"
        stroke="#1c1917"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Armored Caravan Command Token shown on the player's current node.
 */
export function CaravanMarkerIcon({ className = 'h-6 w-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="13" fill="#1b261d" stroke="#f2c063" strokeWidth="2.2" />
      {/* Armored halftrack / lead convoy vehicle pointing north (upward) */}
      <path
        d="M16 6.5L21 12.5V22.5H11V12.5L16 6.5Z"
        fill="#e7c288"
        stroke="#171412"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <rect x="9" y="14" width="2.3" height="8" rx="0.8" fill="#a87932" />
      <rect x="20.7" y="14" width="2.3" height="8" rx="0.8" fill="#a87932" />
      <circle cx="16" cy="15.5" r="2.2" fill="#2c3a28" stroke="#171412" strokeWidth="1" />
      <path d="M16 13.3V9.5" stroke="#171412" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Large Sector Boss Target Emblem at top of chart — customized per Sector 1/2/3.
 */
export function BossEmblemIcon({
  sector,
  className = 'h-24 w-24',
}: {
  sector: SectorNumber;
  className?: string;
}) {
  if (sector === 1) {
    // Sector 1: The Rust-Gate Fortification
    return (
      <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
        {/* Tactical target brackets */}
        <path
          d="M12 24V12H24M72 12H84V24M84 72V84H72M24 84H12V72"
          stroke="#8c1d18"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle
          cx="48"
          cy="48"
          r="33"
          fill="#261b15"
          fillOpacity="0.14"
          stroke="#2b2119"
          strokeWidth="2.5"
          strokeDasharray="7 4"
        />
        {/* Fortified Gate Bastion & Twin Turrets */}
        <path
          d="M20 64V36H31V44H39V28H57V44H65V36H76V64H20Z"
          fill="#35271e"
          stroke="#19130f"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        {/* Armored Gate Arch */}
        <path
          d="M41 64V50C41 46.2 44.1 43 48 43C51.9 43 55 46.2 55 50V64"
          fill="#8c1d18"
          stroke="#e8c88c"
          strokeWidth="2"
        />
        {/* Siege Cannon & Turret Barrels */}
        <path
          d="M48 28V16M25.5 36V25M70.5 36V25"
          stroke="#19130f"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <path
          d="M48 28V16M25.5 36V25M70.5 36V25"
          stroke="#c28e3d"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {/* Fortification crenellation teeth */}
        <path d="M23 56H35M61 56H73" stroke="#e8c88c" strokeWidth="1.8" />
        <circle cx="48" cy="36" r="3.2" fill="#f2c063" stroke="#19130f" strokeWidth="1.4" />
      </svg>
    );
  }

  if (sector === 2) {
    // Sector 2: The Ash-Dreadnought
    return (
      <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
        <path
          d="M12 24V12H24M72 12H84V24M84 72V84H72M24 84H12V72"
          stroke="#8c1d18"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle
          cx="48"
          cy="48"
          r="33"
          fill="#261b15"
          fillOpacity="0.16"
          stroke="#2b2119"
          strokeWidth="2.5"
          strokeDasharray="7 4"
        />
        {/* Massive Triple-Lane War-Rig Hull */}
        <rect x="16" y="42" width="64" height="22" rx="4" fill="#32251d" stroke="#18120e" strokeWidth="2.6" />
        <rect x="28" y="31" width="40" height="16" rx="2.5" fill="#463327" stroke="#18120e" strokeWidth="2.3" />
        {/* Triple Heavy Treads */}
        <rect x="18" y="64" width="16" height="7" rx="2.5" fill="#1a1512" stroke="#c28e3d" strokeWidth="1.5" />
        <rect x="40" y="64" width="16" height="7" rx="2.5" fill="#1a1512" stroke="#c28e3d" strokeWidth="1.5" />
        <rect x="62" y="64" width="16" height="7" rx="2.5" fill="#1a1512" stroke="#c28e3d" strokeWidth="1.5" />
        {/* Triple Weapon Barrels (Flamer / Siege / Mortar) */}
        <path d="M26 42L21 26M48 31V15M70 42L75 26" stroke="#18120e" strokeWidth="4.4" strokeLinecap="round" />
        <path d="M26 42L21 26M48 31V15M70 42L75 26" stroke="#d97706" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="48" cy="48" r="5" fill="#8c1d18" stroke="#f2c063" strokeWidth="1.8" />
      </svg>
    );
  }

  // Sector 3: Heliopolis Outer Blockade
  return (
    <svg viewBox="0 0 96 96" className={className} fill="none" aria-hidden="true">
      <path
        d="M12 24V12H24M72 12H84V24M84 72V84H72M24 84H12V72"
        stroke="#8c1d18"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Radiant Gear-Sun Crest of Heliopolis */}
      <path
        d="M48 11L53 23L65 16L63 29L77 29L68 40L81 48L68 56L77 67L63 67L65 80L53 73L48 85L43 73L31 80L33 67L19 67L28 56L15 48L28 40L19 29L33 29L31 16L43 23L48 11Z"
        fill="#3a2518"
        stroke="#18120e"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <circle cx="48" cy="48" r="18" fill="#8c1d18" stroke="#f2c063" strokeWidth="2.4" />
      <circle cx="48" cy="48" r="10" fill="#231914" stroke="#f2c063" strokeWidth="1.8" />
      <circle cx="48" cy="48" r="4" fill="#f2c063" />
    </svg>
  );
}

/**
 * Dispatcher for regular map node icons (plus compact Boss icon for legend).
 */
export function MapNodeIcon({
  type,
  className = 'h-7 w-7',
}: {
  type: NodeType;
  className?: string;
}) {
  switch (type) {
    case 'NODE_SKIRMISH':
      return <SkirmishMapIcon className={className} />;
    case 'NODE_ELITE':
      return <EliteMapIcon className={className} />;
    case 'NODE_SETTLEMENT':
      return <SettlementMapIcon className={className} />;
    case 'NODE_UNKNOWN':
      return <UnknownMapIcon className={className} />;
    case 'NODE_BIVOUAC':
      return <BivouacMapIcon className={className} />;
    case 'NODE_BOSS':
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
          <polygon
            points="18,3 31,10.5 31,25.5 18,33 5,25.5 5,10.5"
            fill="#5e1914"
            stroke="#1b1410"
            strokeWidth="2.2"
          />
          <polygon
            points="18,7.5 27,12.7 27,23.3 18,28.5 9,23.3 9,12.7"
            stroke="#f2c063"
            strokeWidth="1.3"
          />
          <path
            d="M18 11L20.2 15.6L25.2 16.2L21.5 19.6L22.5 24.5L18 22L13.5 24.5L14.5 19.6L10.8 16.2L15.8 15.6L18 11Z"
            fill="#f2c063"
          />
        </svg>
      );
  }
}

/**
 * Compact military route-line sample icon for terrain legend and route cards.
 */
export function TerrainRouteIcon({
  terrain,
  className = 'h-4 w-7',
}: {
  terrain: TerrainType;
  className?: string;
}) {
  switch (terrain) {
    case 'HARDPACK_ROAD':
      return (
        <svg viewBox="0 0 28 14" className={className} fill="none" aria-hidden="true">
          <path d="M2 5H26" stroke="#4d7c3f" strokeWidth="1.8" strokeDasharray="6 3" />
          <path d="M2 9H26" stroke="#4d7c3f" strokeWidth="1.8" strokeDasharray="6 3" />
        </svg>
      );
    case 'SALT_FLATS':
      return (
        <svg viewBox="0 0 28 14" className={className} fill="none" aria-hidden="true">
          <path d="M2 7H26" stroke="#d6c5a3" strokeWidth="2.2" strokeDasharray="5 4" strokeLinecap="round" />
        </svg>
      );
    case 'DEEP_DUNES':
      return (
        <svg viewBox="0 0 28 14" className={className} fill="none" aria-hidden="true">
          <path
            d="M2 8.5Q8 3.5 14 8.5T26 8.5"
            stroke="#d97706"
            strokeWidth="2.2"
            strokeDasharray="2.5 3.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'RAIDER_PASS':
      return (
        <svg viewBox="0 0 28 14" className={className} fill="none" aria-hidden="true">
          <path
            d="M2 9L7 4.5L12 9L17 4.5L22 9L26 5.5"
            stroke="#dc2626"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}
