"use client";

import { useEffect, useState } from "react";

import { MoonIcon, SunIcon } from "@/components/Icons";

type ThemeMode = "dark" | "light";

const THEME_STORAGE_KEY = "archee-anything-theme";

function readStoredTheme(): ThemeMode {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeMode>("dark");

  useEffect(() => {
    const initial = readStoredTheme();
    document.documentElement.dataset.theme = initial;
    setTheme(initial);
  }, []);

  const toggle = (): void => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      void 0;
    }
    setTheme(next);
  };

  return (
    <button
      type="button"
      className="nav-link theme-toggle"
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      aria-pressed={theme === "light"}
      onClick={toggle}
      title={theme === "dark" ? "Light theme" : "Dark theme"}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
