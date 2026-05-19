import { MonitorPlay, RadioTower } from "lucide-react";
import { useEffect, useRef } from "react";

type Props = {
  title: string;
  stream?: MediaStream;
  muted?: boolean;
  placeholder: string;
};

export function VideoPanel({ title, stream, muted = false, placeholder }: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream ?? null;
    }
  }, [stream]);

  return (
    <section className="video-panel">
      <div className="panel-heading">
        <MonitorPlay size={18} />
        <span>{title}</span>
      </div>
      <div className="video-frame">
        {stream ? (
          <video ref={ref} autoPlay playsInline muted={muted} />
        ) : (
          <div className="video-placeholder">
            <RadioTower size={26} />
            <span>{placeholder}</span>
          </div>
        )}
      </div>
    </section>
  );
}

