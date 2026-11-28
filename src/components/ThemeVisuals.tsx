import React, { useEffect, useId, useState } from "react";

export type ShieldColor = "blue" | "red" | "amber" | "green";

interface SpaceBackgroundProps {
  variant?: "hero" | "subtle";
}

const HERO_PARTICLES = [
  { left: "11%", bottom: "19%", size: 2, opacity: 0.48 },
  { left: "18%", bottom: "26%", size: 3, opacity: 0.6 },
  { left: "24%", bottom: "15%", size: 2, opacity: 0.36 },
  { left: "31%", bottom: "23%", size: 2, opacity: 0.52 },
  { left: "38%", bottom: "18%", size: 3, opacity: 0.45 },
  { left: "46%", bottom: "27%", size: 2, opacity: 0.58 },
  { left: "53%", bottom: "21%", size: 3, opacity: 0.65 },
  { left: "61%", bottom: "25%", size: 2, opacity: 0.42 },
  { left: "69%", bottom: "17%", size: 3, opacity: 0.55 },
  { left: "76%", bottom: "24%", size: 2, opacity: 0.46 },
  { left: "84%", bottom: "19%", size: 2, opacity: 0.52 },
  { left: "90%", bottom: "14%", size: 2, opacity: 0.35 },
];

export const SpaceBackground: React.FC<SpaceBackgroundProps> = ({ variant = "subtle" }) => {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 pointer-events-none overflow-hidden bg-[#03040A]"
    >
      {/* Faint 24px dot grid masked to fade toward edges */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(rgba(135, 185, 219, 0.08) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
          maskImage:
            "radial-gradient(ellipse 78% 72% at 50% 42%, #000 35%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 78% 72% at 50% 42%, #000 35%, transparent 100%)",
        }}
      />

      {/* Top-left soft diagonal light beam */}
      <div
        className="ss-beam-a absolute -top-44 -left-32 w-[58vw] max-w-[780px] h-[520px] blur-3xl opacity-80"
        style={{
          background:
            "linear-gradient(135deg, rgba(47, 91, 255, 0.10) 0%, rgba(135, 185, 219, 0.07) 42%, transparent 78%)",
        }}
      />

      {/* Top-right soft diagonal light beam */}
      <div
        className="ss-beam-b absolute -top-48 -right-32 w-[54vw] max-w-[740px] h-[500px] blur-3xl opacity-75"
        style={{
          background:
            "linear-gradient(225deg, rgba(47, 91, 255, 0.09) 0%, rgba(5, 18, 91, 0.10) 45%, transparent 78%)",
        }}
      />

      {/* Deep ambient radial core behind top content */}
      <div
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[90vw] max-w-[1100px] h-[420px] blur-3xl"
        style={{
          background:
            "radial-gradient(ellipse at 50% 0%, rgba(5, 18, 91, 0.42) 0%, transparent 72%)",
        }}
      />

      {/* Hero-only planet horizon + sparse particle field */}
      {variant === "hero" && (
        <>
          {HERO_PARTICLES.map((p, idx) => (
            <span
              key={idx}
              className="absolute rounded-full bg-[#87B9DB]"
              style={{
                left: p.left,
                bottom: p.bottom,
                width: `${p.size}px`,
                height: `${p.size}px`,
                opacity: p.opacity,
                boxShadow: "0 0 8px rgba(47, 91, 255, 0.85)",
              }}
            />
          ))}

          {/* Atmospheric rim bloom */}
          <div
            className="absolute left-1/2 -translate-x-1/2 -bottom-[420px] sm:-bottom-[460px] w-[155vw] max-w-[2000px] h-[560px] rounded-[50%] blur-2xl"
            style={{
              background:
                "radial-gradient(ellipse at 50% 8%, rgba(47, 91, 255, 0.42) 0%, rgba(5, 18, 91, 0.25) 38%, transparent 68%)",
            }}
          />

          {/* Crisp planet horizon ellipse with bright blue rim light */}
          <div
            className="absolute left-1/2 -translate-x-1/2 -bottom-[455px] sm:-bottom-[490px] w-[150vw] max-w-[1920px] h-[540px] rounded-[50%]"
            style={{
              background:
                "radial-gradient(ellipse at 50% 0%, rgba(5, 18, 91, 0.92) 0%, #03040A 44%)",
              borderTop: "2px solid rgba(135, 185, 219, 0.62)",
              boxShadow:
                "0 -10px 44px rgba(47, 91, 255, 0.55), inset 0 12px 32px rgba(47, 91, 255, 0.32)",
            }}
          />
        </>
      )}
    </div>
  );
};

interface GlowShieldProps {
  color?: ShieldColor;
  size?: number;
  className?: string;
  animate?: boolean;
}

const SHIELD_PALETTE: Record<
  ShieldColor,
  {
    top: string;
    mid: string;
    bottom: string;
    rim: string;
    glow: string;
    check: string;
  }
> = {
  blue: {
    top: "#4C7BFF",
    mid: "#2F5BFF",
    bottom: "#05125B",
    rim: "#87B9DB",
    glow: "rgba(47, 91, 255, 0.65)",
    check: "#F2F5FF",
  },
  red: {
    top: "#FF6B79",
    mid: "#FF4D5E",
    bottom: "#7A1120",
    rim: "#FFB8C0",
    glow: "rgba(255, 77, 94, 0.65)",
    check: "#FFFFFF",
  },
  amber: {
    top: "#FFC95C",
    mid: "#FFB020",
    bottom: "#784904",
    rim: "#FFE2A6",
    glow: "rgba(255, 176, 32, 0.6)",
    check: "#03040A",
  },
  green: {
    top: "#4FE8B8",
    mid: "#22D39A",
    bottom: "#085741",
    rim: "#A8F7DD",
    glow: "rgba(34, 211, 154, 0.6)",
    check: "#03040A",
  },
};

export const GlowShield: React.FC<GlowShieldProps> = ({
  color = "blue",
  size = 56,
  className = "",
  animate = true,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const uid = useId().replace(/:/g, "");
  const pal = SHIELD_PALETTE[color];

  useEffect(() => {
    setImgFailed(false);
  }, [color]);

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${
        animate ? "ss-shield-float" : ""
      } ${className}`}
      style={
        {
          width: size,
          height: size,
          "--ss-shield-glow": pal.glow,
        } as React.CSSProperties
      }
      aria-hidden="true"
    >
      {/* Subtle radial bloom behind shield */}
      <span
        className="absolute inset-0 rounded-full blur-xl opacity-55"
        style={{ background: pal.glow }}
      />

      {!imgFailed ? (
        <img
          key={color}
          src={`/theme/shield-${color}.png`}
          alt=""
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="relative w-full h-full object-contain"
        />
      ) : (
        <svg
          viewBox="0 0 64 64"
          width={size}
          height={size}
          className="relative w-full h-full"
          fill="none"
        >
          <defs>
            <linearGradient id={`ss-grad-${uid}`} x1="32" y1="4" x2="32" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={pal.top} />
              <stop offset="52%" stopColor={pal.mid} />
              <stop offset="100%" stopColor={pal.bottom} />
            </linearGradient>
            <linearGradient id={`ss-rim-${uid}`} x1="32" y1="4" x2="32" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={pal.rim} stopOpacity="0.95" />
              <stop offset="100%" stopColor={pal.mid} stopOpacity="0.35" />
            </linearGradient>
          </defs>
          <path
            d="M32 5L54 14V30.5C54 45.2 44.6 55.6 32 59.5C19.4 55.6 10 45.2 10 30.5V14L32 5Z"
            fill={`url(#ss-grad-${uid})`}
            stroke={`url(#ss-rim-${uid})`}
            strokeWidth="2.2"
          />
          {/* Inner glossy top rim */}
          <path
            d="M32 9L50 16.4V30.2C50 42.3 42.2 51.2 32 54.8C21.8 51.2 14 42.3 14 30.2V16.4L32 9Z"
            stroke="#FFFFFF"
            strokeOpacity="0.22"
            strokeWidth="1"
          />
          {color === "red" ? (
            <>
              <path
                d="M32 21V34"
                stroke={pal.check}
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <circle cx="32" cy="42.5" r="2.6" fill={pal.check} />
            </>
          ) : color === "amber" ? (
            <>
              <path
                d="M32 22V34"
                stroke={pal.check}
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <circle cx="32" cy="42.5" r="2.6" fill={pal.check} />
            </>
          ) : (
            <path
              d="M23 32.5L29.5 39L42 25.5"
              stroke={pal.check}
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
      )}
    </span>
  );
};

interface PulseRingsProps {
  color?: ShieldColor;
  size?: number;
  className?: string;
}

const RING_COLOR: Record<ShieldColor, string> = {
  blue: "rgba(47, 91, 255, 0.55)",
  red: "rgba(255, 77, 94, 0.6)",
  amber: "rgba(255, 176, 32, 0.55)",
  green: "rgba(34, 211, 154, 0.55)",
};

export const PulseRings: React.FC<PulseRingsProps> = ({
  color = "blue",
  size = 112,
  className = "",
}) => {
  const borderColor = RING_COLOR[color];
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inline-flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <span
        className="ss-pulse-ring absolute inset-0 rounded-full border-2"
        style={{ borderColor, animationDelay: "0s" }}
      />
      <span
        className="ss-pulse-ring absolute inset-0 rounded-full border-2"
        style={{ borderColor, animationDelay: "0.75s" }}
      />
      <span
        className="ss-pulse-ring absolute inset-0 rounded-full border"
        style={{ borderColor, animationDelay: "1.5s" }}
      />
    </span>
  );
};
