"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

export function AppThemeProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
      storageKey="caption-gallery-theme"
      themes={["light", "dark"]}
    >
      {children}
    </ThemeProvider>
  );
}
