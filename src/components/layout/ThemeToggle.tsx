"use client";

import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { THEME_KEY } from "@/lib/theme";

export function ThemeToggle() {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Açık veya koyu temaya geç"
      title="Açık veya koyu tema"
      onClick={() => {
        const dark = document.documentElement.classList.toggle("dark");
        try {
          localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
        } catch {
          // Depolama kapalıysa tema yalnızca bu sayfada geçerli olur.
        }
      }}
    >
      <Sun className="hidden dark:block" strokeWidth={1.75} />
      <Moon className="dark:hidden" strokeWidth={1.75} />
    </Button>
  );
}
