"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ThemeToggle } from "@/components/ThemeToggle";
import { SEAL_RECORDS } from "@/lib/seal";

const DEFAULT_SEAL_ID = SEAL_RECORDS[0]?.sealId ?? "seal-gear-m2z24-01";

type NavSection = "explore" | "users" | "share" | "sync" | "catalog" | "seal" | null;

function activeSection(pathname: string): NavSection {
  if (pathname === "/" || pathname.startsWith("/explore") || pathname.startsWith("/browse")) {
    return "explore";
  }
  if (pathname.startsWith("/repos/")) {
    return "explore";
  }
  if (pathname.startsWith("/@")) {
    const segments = pathname.slice(2).split("/").filter(Boolean);
    if (segments.length <= 1 || segments[1] === "starred" || segments[1] === "repos") {
      return "users";
    }
    return "explore";
  }
  if (pathname.startsWith("/users") || pathname.startsWith("/creators")) {
    return "users";
  }
  if (pathname.startsWith("/share") || pathname.startsWith("/new")) {
    return "share";
  }
  if (pathname.startsWith("/sync") || pathname.startsWith("/github")) {
    return "sync";
  }
  if (pathname.startsWith("/parts")) {
    return "catalog";
  }
  if (pathname === "/s" || pathname.startsWith("/s/")) {
    return "seal";
  }
  return null;
}

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const active = activeSection(pathname);

  return (
    <header className="topbar">
      <Link className="brand" href="/">
        <span className="brand-mark">Archee Anything</span>
        <span className="brand-sub">open mechanical registry</span>
      </Link>
      <nav className="nav-links" aria-label="Primary">
        <Link className={`nav-link${active === "explore" ? " active" : ""}`} href="/explore">
          Explore
        </Link>
        <Link className={`nav-link${active === "users" ? " active" : ""}`} href="/users">
          Users
        </Link>
        <Link className={`nav-link${active === "share" ? " active" : ""}`} href="/share">
          Share
        </Link>
        <Link className={`nav-link${active === "sync" ? " active" : ""}`} href="/sync">
          Sync
        </Link>
        <Link className={`nav-link${active === "catalog" ? " active" : ""}`} href="/parts">
          Workbench
        </Link>
        <Link
          className={`nav-link${active === "seal" ? " active" : ""}`}
          href={`/s/${encodeURIComponent(DEFAULT_SEAL_ID)}`}
        >
          Seal
        </Link>
        <a
          className="nav-link"
          href="https://studio.archee.studio"
          target="_blank"
          rel="noopener noreferrer"
        >
          Studio ↗
        </a>
        <a
          className="nav-link"
          href="https://studio.archee.studio/login"
          target="_blank"
          rel="noopener noreferrer"
        >
          Sign in / Sign up ↗
        </a>
        <ThemeToggle />
      </nav>
    </header>
  );
}
