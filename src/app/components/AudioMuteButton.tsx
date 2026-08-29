import { useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { audioSettings } from "../services/audioSettings";

interface AudioMuteButtonProps {
  className?: string;
  showLabel?: boolean;
}

export function AudioMuteButton({ className = "", showLabel = false }: AudioMuteButtonProps) {
  const muted = useSyncExternalStore(
    audioSettings.subscribe,
    audioSettings.getMuted,
    audioSettings.getMuted,
  );
  const Icon = muted ? VolumeX : Volume2;
  const label = muted ? "开启声音" : "一键静音";

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={muted}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        audioSettings.toggle();
      }}
      className={`group inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-full border border-white/10 bg-black/30 px-2.5 text-slate-300 shadow-[0_8px_24px_rgba(0,0,0,0.2)] backdrop-blur-md transition duration-200 hover:border-[#c9a84c]/35 hover:bg-white/10 hover:text-[#dec678] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a84c]/60 ${className}`}
    >
      <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
      {showLabel ? <span className="text-[11px] tracking-wide">{muted ? "已静音" : "声音"}</span> : null}
    </button>
  );
}
