"use client";

import React, { useState } from "react";
import { deterministicFallbackImage } from "@/lib/format";

export interface SafeImgProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> {
  src?: string | null;
  alt: string;
  fallbackSrc?: string;
  fallbackSeed?: string | number;
  fallbackNode?: React.ReactNode;
}

export function SafeImg({
  src,
  alt,
  fallbackSrc,
  fallbackSeed,
  fallbackNode,
  className,
  onError,
  ...rest
}: SafeImgProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const trimmedSrc = src?.trim() || "";
  const computedFallback = fallbackSrc || deterministicFallbackImage(fallbackSeed ?? alt);
  const hasFailed = !trimmedSrc || failedSrc === trimmedSrc;

  if (hasFailed && fallbackNode !== undefined) {
    return <>{fallbackNode}</>;
  }

  const resolvedSrc = hasFailed ? computedFallback : trimmedSrc;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      src={resolvedSrc}
      alt={alt}
      className={className}
      onError={(e) => {
        if (trimmedSrc && resolvedSrc === trimmedSrc) {
          setFailedSrc(trimmedSrc);
        }
        onError?.(e);
      }}
    />
  );
}
