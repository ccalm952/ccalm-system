import * as React from "react";

import {
  decodeImageUrl,
  loadPatientImageUrl,
  peekPatientImageUrl,
  type PatientImageBlobKind,
} from "@/lib/patient-images/blob";
import { cn } from "cn";

export function AuthImage({
  imageId,
  alt,
  className,
  kind = "file",
  lazy = false,
}: {
  imageId: number;
  alt: string;
  className?: string;
  kind?: PatientImageBlobKind;
  lazy?: boolean;
}) {
  const holderRef = React.useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = React.useState(
    () => !lazy || Boolean(peekPatientImageUrl(imageId, kind)),
  );
  const [url, setUrl] = React.useState<string | null>(() =>
    peekPatientImageUrl(imageId, kind),
  );

  React.useEffect(() => {
    if (!lazy || visible) return;
    const node = holderRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [lazy, visible]);

  React.useEffect(() => {
    if (!visible) return;
    const cached = peekPatientImageUrl(imageId, kind);
    if (cached) {
      setUrl(cached);
      return;
    }
    setUrl(null);
    let cancelled = false;
    void loadPatientImageUrl(imageId, kind)
      .then(async (next) => {
        await decodeImageUrl(next);
        if (!cancelled) setUrl(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [imageId, kind, visible]);

  if (!url) {
    return <div ref={holderRef} className={cn("bg-muted", className)} />;
  }
  return <img src={url} alt={alt} className={className} />;
}
