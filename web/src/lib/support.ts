function configuredSupportUrl() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_STALLINK_SUPPORT_URL?.trim() || "");
    return url.protocol === "https:" || url.protocol === "mailto:" ? url.href : null;
  } catch {
    return null;
  }
}

export const supportUrl = configuredSupportUrl();
