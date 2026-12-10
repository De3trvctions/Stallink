"use client";

import React, { useState } from "react";

export interface SafeImgProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> {
  src?: string | null;
  alt: string;
  fallbackSrc?: string;
  fallbackNode?: React.ReactNode;
}

export function SafeImg({ src, alt, fallbackSrc, fallbackNode, className, onError, ...rest }: SafeImgProps) {
  const [failedSources, setFailedSources] = useState<string[]>([]);

  const primary = src?.trim();
  const fallback = fallbackSrc?.trim();
  const primaryAvailable = primary && !failedSources.includes(primary);

  if (!primaryAvailable && fallbackNode !== undefined) {
    return <>{fallbackNode}</>;
  }

  const resolvedSrc = primaryAvailable ? primary : fallback;

  if (!resolvedSrc || failedSources.includes(resolvedSrc)) {
    const label = primary || fallback ? "图片暂不可用" : "暂无图片";
    return (
      <span className={`mh-image-placeholder ${className ?? ""}`} role="img" aria-label={alt ? `${alt}，${label}` : label}>
        <span>{label}</span>
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      src={resolvedSrc}
      alt={alt}
      className={className}
      onError={(e) => {
        setFailedSources((previous) => [...previous, resolvedSrc]);
        onError?.(e);
      }}
    />
  );
}
