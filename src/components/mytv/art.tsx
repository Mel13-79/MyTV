import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

export function lettersOf(name: string): string {
  const parts = name
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "TV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function Monogram({ name, className }: { name: string; className?: string }) {
  return (
    <div
      className={cn("grid place-items-center bg-raised font-semibold tracking-wide text-accent", className)}
      aria-hidden
    >
      {lettersOf(name)}
    </div>
  );
}

export function ChannelArt({
  name,
  logo,
  epoch,
  className,
  imgClassName,
}: {
  name: string;
  logo: string;
  epoch: number;
  className?: string;
  imgClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [logo, epoch]);
  if (!logo || failed) return <Monogram name={name} className={className} />;
  return (
    <img
      src={logo}
      alt=""
      className={cn("bg-raised object-contain", imgClassName ?? className)}
      onError={() => setFailed(true)}
    />
  );
}
