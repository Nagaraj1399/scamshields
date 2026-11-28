import React from "react";
import { GlowShield, SpaceBackground } from "./ThemeVisuals.tsx";

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || "Unexpected error" };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen relative text-[#F2F5FF] flex items-center justify-center p-6">
          <SpaceBackground variant="subtle" />
          <div className="relative z-10 max-w-md w-full ss-card border-[#FFB020]/45 shadow-[0_20px_54px_rgba(3,4,10,0.8),0_0_36px_rgba(255,176,32,0.18)] p-7 sm:p-8 text-center space-y-5 ss-enter">
            <div className="flex justify-center">
              <GlowShield color="amber" size={64} animate={false} />
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold text-[#F2F5FF]">
                Something went wrong
              </h2>
              <p className="text-base text-[#A9B6D3] leading-relaxed">
                Please reload the page and try again. Your family data remains safe.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[52px] ss-btn-primary text-base"
            >
              Reload ScamShield
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
