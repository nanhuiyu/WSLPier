import { cn } from "@/lib/utils";

type IconKind =
  | "ubuntu"
  | "debian"
  | "arch"
  | "fedora"
  | "alpine"
  | "opensuse"
  | "kali"
  | "docker"
  | "oracle"
  | "generic";

interface IconConfig {
  kind: IconKind;
  label: string;
  bg: string;
  fg: string;
  accent: string;
}

const distroConfigs: Record<string, IconConfig> = {
  ubuntu: {
    kind: "ubuntu",
    label: "Ubuntu",
    bg: "#fff1e7",
    fg: "#e95420",
    accent: "#77216f",
  },
  debian: {
    kind: "debian",
    label: "Debian",
    bg: "#fff0f4",
    fg: "#d70a53",
    accent: "#8f0038",
  },
  arch: {
    kind: "arch",
    label: "Arch",
    bg: "#e8f5ff",
    fg: "#1793d1",
    accent: "#0f5f8f",
  },
  fedora: {
    kind: "fedora",
    label: "Fedora",
    bg: "#eef4ff",
    fg: "#294172",
    accent: "#51a2da",
  },
  alpine: {
    kind: "alpine",
    label: "Alpine",
    bg: "#edfafa",
    fg: "#0d597f",
    accent: "#79d4e4",
  },
  opensuse: {
    kind: "opensuse",
    label: "openSUSE",
    bg: "#effde8",
    fg: "#73ba25",
    accent: "#1f7a3f",
  },
  sles: {
    kind: "opensuse",
    label: "SLES",
    bg: "#effde8",
    fg: "#73ba25",
    accent: "#1f7a3f",
  },
  kali: {
    kind: "kali",
    label: "Kali",
    bg: "#edf3ff",
    fg: "#2777ff",
    accent: "#1b2b4b",
  },
  oracle: {
    kind: "oracle",
    label: "Oracle Linux",
    bg: "#fff0f0",
    fg: "#c74634",
    accent: "#7a1f16",
  },
  "ubuntu-20.04": {
    kind: "ubuntu",
    label: "Ubuntu",
    bg: "#fff1e7",
    fg: "#e95420",
    accent: "#77216f",
  },
  "ubuntu-22.04": {
    kind: "ubuntu",
    label: "Ubuntu",
    bg: "#fff1e7",
    fg: "#e95420",
    accent: "#77216f",
  },
  "ubuntu-24.04": {
    kind: "ubuntu",
    label: "Ubuntu",
    bg: "#fff1e7",
    fg: "#e95420",
    accent: "#77216f",
  },
};

const genericConfig: IconConfig = {
  kind: "generic",
  label: "Linux",
  bg: "#eef2ff",
  fg: "#4f46e5",
  accent: "#111827",
};

interface DistroIconProps {
  distroType: string;
  name: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}

export function DistroIcon({ distroType, name, className, size = "md" }: DistroIconProps) {
  const config = resolveConfig(distroType, name);

  const sizeClass = {
    sm: "h-7 w-7",
    md: "h-8 w-8",
    lg: "h-12 w-12",
  }[size];

  return (
    <span
      className={cn(
        "relative inline-flex items-center justify-center overflow-hidden rounded-2xl shadow-sm ring-1 ring-black/5",
        sizeClass,
        className
      )}
      style={{ backgroundColor: config.bg }}
      role="img"
      aria-label={config.label}
      title={config.label}
    >
      <span className="absolute left-1 top-1 h-1.5 w-1.5 rounded-full bg-white/70" />
      <span className="absolute right-1.5 top-2 h-1 w-1 rounded-full bg-white/60" />
      <DistroGlyph config={config} />
    </span>
  );
}

function resolveConfig(distroType: string, name: string): IconConfig {
  const normalizedType = distroType.toLowerCase();
  const normalizedName = name.toLowerCase();

  if (normalizedName === "docker-desktop" || normalizedName === "docker-desktop-data") {
    return {
      kind: "docker",
      label: "Docker Desktop",
      bg: "#e9f7ff",
      fg: "#1d63ed",
      accent: "#0b214a",
    };
  }

  return (
    distroConfigs[normalizedType] ||
    distroConfigs[normalizedName] ||
    Object.entries(distroConfigs).find(([key]) => normalizedName.includes(key))?.[1] ||
    genericConfig
  );
}

function DistroGlyph({ config }: { config: IconConfig }) {
  switch (config.kind) {
    case "ubuntu":
      return <UbuntuGlyph config={config} />;
    case "debian":
      return <DebianGlyph config={config} />;
    case "arch":
      return <ArchGlyph config={config} />;
    case "fedora":
      return <FedoraGlyph config={config} />;
    case "alpine":
      return <AlpineGlyph config={config} />;
    case "opensuse":
      return <SuseGlyph config={config} />;
    case "kali":
      return <KaliGlyph config={config} />;
    case "docker":
      return <DockerGlyph config={config} />;
    case "oracle":
      return <OracleGlyph config={config} />;
    default:
      return <PenguinGlyph config={config} />;
  }
}

function CuteFace({ x = 16, y = 17, color = "#1f2937" }: { x?: number; y?: number; color?: string }) {
  return (
    <g>
      <circle cx={x - 3.2} cy={y - 1.4} r="0.9" fill={color} />
      <circle cx={x + 3.2} cy={y - 1.4} r="0.9" fill={color} />
      <path d={`M ${x - 2} ${y + 1.8} Q ${x} ${y + 3.2} ${x + 2} ${y + 1.8}`} fill="none" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
      <circle cx={x - 5.2} cy={y + 0.9} r="1.1" fill="#ff9fba" opacity="0.75" />
      <circle cx={x + 5.2} cy={y + 0.9} r="1.1" fill="#ff9fba" opacity="0.75" />
    </g>
  );
}

function Sparkle({ x, y, color = "#fff" }: { x: number; y: number; color?: string }) {
  return (
    <path
      d={`M ${x} ${y - 2} L ${x + 0.7} ${y - 0.7} L ${x + 2} ${y} L ${x + 0.7} ${y + 0.7} L ${x} ${y + 2} L ${x - 0.7} ${y + 0.7} L ${x - 2} ${y} L ${x - 0.7} ${y - 0.7} Z`}
      fill={color}
      opacity="0.9"
    />
  );
}

function UbuntuGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <circle cx="16" cy="16" r="9.6" fill={config.fg} />
      <circle cx="16" cy="16" r="5.5" fill="#fff7ed" />
      <circle cx="16" cy="5.3" r="2.7" fill={config.accent} />
      <circle cx="6.8" cy="21.3" r="2.7" fill={config.accent} />
      <circle cx="25.2" cy="21.3" r="2.7" fill={config.accent} />
      <Sparkle x={25} y={8} />
      <CuteFace y={16.7} color={config.accent} />
    </svg>
  );
}

function DebianGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <circle cx="16" cy="16" r="10.5" fill="#fff" opacity="0.92" />
      <path d="M22 8.8c-4.8-3.5-12.7-.8-13.8 5.9-.9 5.2 3.4 9 8.2 8.7 3.5-.2 6-2.5 5.9-5.2-.1-2.3-2.2-3.4-4-2.9-1.7.4-2.4 1.9-1.9 3" fill="none" stroke={config.fg} strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="10.6" cy="23.8" r="2.2" fill={config.accent} />
      <CuteFace y={16.2} color={config.accent} />
    </svg>
  );
}

function ArchGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <path d="M16 4.5 5.4 26.5h21.2L16 4.5Z" fill={config.fg} />
      <path d="M16 10.6 12.8 20h6.4L16 10.6Z" fill="#dff5ff" opacity="0.95" />
      <path d="M9.8 26.5c2-3.7 4.1-5.4 6.2-5.4s4.2 1.7 6.2 5.4" fill={config.accent} opacity="0.32" />
      <CuteFace y={18.1} color={config.accent} />
    </svg>
  );
}

function FedoraGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <rect x="6" y="6" width="20" height="20" rx="9" fill={config.fg} />
      <path d="M15.3 11.6h4.1a3.1 3.1 0 0 1 0 6.2h-4.1v4.4" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M15.3 17.8h-1.4a3 3 0 0 1 0-6h1.4" fill="none" stroke={config.accent} strokeWidth="2.2" strokeLinecap="round" />
      <CuteFace y={18.7} color="#fff" />
    </svg>
  );
}

function AlpineGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <path d="M4.5 25.5 13 8.2l5 8.1 3-4.2 6.5 13.4h-23Z" fill={config.fg} />
      <path d="M13 8.2 10 18.2l3.5-2.9 4.5 1-5-8.1Z" fill="#fff" opacity="0.92" />
      <path d="M20.9 12.1 18.7 19l2.7-2.1 3.7 8.6h2.4l-6.6-13.4Z" fill={config.accent} />
      <CuteFace y={21.1} color="#fff" />
    </svg>
  );
}

function SuseGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <path d="M7 18.3c0-5.1 4.3-9.2 9.6-9.2 4.9 0 8.7 3.3 8.7 7.4 0 3.3-2.6 5.9-6.2 5.9h-3.5" fill="none" stroke={config.fg} strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="19.6" cy="16.2" r="2.3" fill={config.accent} />
      <circle cx="20.2" cy="15.6" r="0.7" fill="#fff" />
      <path d="M6 22.4c3.1 2.2 7.7 2.4 11 .4" stroke={config.fg} strokeWidth="2.5" strokeLinecap="round" />
      <Sparkle x={8} y={8} color={config.accent} />
    </svg>
  );
}

function KaliGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <path d="M5.5 20.2c5.8-1.1 8.4-5.5 10.7-12 1.7 4.2 3.9 7.4 10.3 8.7-5 1.1-7.9 3.4-8.9 8-2.5-3-6.2-4.2-12.1-4.7Z" fill={config.fg} />
      <path d="M12.2 18.4c2.2-.9 3.7-2.5 4.8-5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="21" cy="16.1" r="1.1" fill="#fff" />
      <circle cx="21.3" cy="16" r="0.45" fill={config.accent} />
      <path d="M13.2 21.8c1.1.9 2.6 1.1 4 .2" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function DockerGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <circle cx="26" cy="8" r="1.3" fill={config.fg} opacity="0.35" />
      <circle cx="23" cy="5.5" r="0.9" fill={config.fg} opacity="0.28" />
      <path d="M5.8 18.6h15.8c1.6 0 2.8-.6 3.8-1.7.6 4.1-2.8 8.1-8.7 8.1h-3.8C8.8 25 6.3 22.6 5.8 18.6Z" fill={config.fg} />
      <path d="M23 16.4c1.2-2.3 3.7-3.2 5.7-2.3-.7 2.2-2.9 3.3-5.7 2.3Z" fill={config.accent} />
      <rect x="8" y="12" width="3.2" height="3.2" rx="0.8" fill="#fff" />
      <rect x="12" y="12" width="3.2" height="3.2" rx="0.8" fill="#fff" />
      <rect x="16" y="12" width="3.2" height="3.2" rx="0.8" fill="#fff" />
      <rect x="12" y="8" width="3.2" height="3.2" rx="0.8" fill="#fff" />
      <circle cx="10" cy="20.8" r="0.75" fill={config.bg} />
      <path d="M13 22c1.8 1 4.4 1 6.4 0" stroke={config.bg} strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function OracleGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <rect x="5" y="9.5" width="22" height="13" rx="6.5" fill="#fff" stroke={config.fg} strokeWidth="3" />
      <path d="M11 16h10" stroke={config.accent} strokeWidth="2.5" strokeLinecap="round" />
      <CuteFace y={16.4} color={config.accent} />
    </svg>
  );
}

function PenguinGlyph({ config }: { config: IconConfig }) {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
      <ellipse cx="16" cy="16" rx="8.4" ry="10.7" fill={config.accent} />
      <ellipse cx="16" cy="18" rx="5.6" ry="6.9" fill="#fff" />
      <circle cx="13" cy="12.3" r="1.1" fill="#fff" />
      <circle cx="19" cy="12.3" r="1.1" fill="#fff" />
      <circle cx="13.2" cy="12.4" r="0.45" fill={config.accent} />
      <circle cx="19.2" cy="12.4" r="0.45" fill={config.accent} />
      <path d="M14.2 15.2 16 17l1.8-1.8" fill={config.fg} />
      <circle cx="11.4" cy="17.5" r="1.1" fill="#ff9fba" opacity="0.8" />
      <circle cx="20.6" cy="17.5" r="1.1" fill="#ff9fba" opacity="0.8" />
      <path d="M11.5 25.5 15 23.8M20.5 25.5 17 23.8" stroke={config.fg} strokeWidth="2" strokeLinecap="round" />
      <Sparkle x={24} y={7} color={config.fg} />
    </svg>
  );
}
