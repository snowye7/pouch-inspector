"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

interface NavigationItem {
  href: string;
  label: string;
  icon?: ReactNode;
}

export function ModuleNavigation({ items }: { items: readonly NavigationItem[] }) {
  const pathname = usePathname();

  return (
    <nav className="module-navigation" aria-label="页面导航">
      <ul>
        {items.map(({ href, label, icon }) => (
          <li key={href}>
            <Link
              className="module-link"
              href={href}
              aria-current={pathname === href ? "page" : undefined}
            >
              {icon}
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
