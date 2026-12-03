"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Studio" },
  { href: "/join", label: "Join" },
  { href: "/try", label: "For judges" },
];

export function SiteHeader() {
  const path = usePathname();
  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="Polyclass home">
        <span className="mark" aria-hidden="true">
          <i /><i /><i /><i />
        </span>
        Polyclass
      </Link>
      <nav className="nav" aria-label="Primary">
        {LINKS.map((link) => {
          const current = link.href === "/" ? path === "/" : path.startsWith(link.href);
          return (
            <Link key={link.href} href={link.href} aria-current={current ? "page" : undefined}>
              {link.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
