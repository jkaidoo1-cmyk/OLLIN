"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ClipboardList,
  House,
  LayoutGrid,
  LifeBuoy,
  ListChecks,
  LogIn,
  Menu,
  Plus,
  UserRound,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/Logo";

const mainItems = [
  { href: "/dashboard", label: "Home", icon: House },
  { href: "/dashboard/test-quizzes", label: "Test quizzes", icon: LayoutGrid },
  { href: "/dashboard/quizzes", label: "My quizzes", icon: ClipboardList },
  { href: "/dashboard/attempts", label: "My attempts", icon: ListChecks },
];

const accountItems = [
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/profile", label: "Profile", icon: UserRound },
  { href: "/support", label: "Help & support", icon: LifeBuoy },
];

/**
 * Desktop navigation rail. Shown only on wide screens (1024px and up); the
 * phone layout keeps its bottom bar. It gives the same destinations as the
 * bottom bar, plus the list pages no longer hidden behind "View all".
 */
export function Sidebar({
  unreadCount = 0,
  open = true,
  onOpen,
  onClose,
}: {
  unreadCount?: number;
  open?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
}) {
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === "/dashboard") return pathname === "/dashboard";
    if (href === "/dashboard/test-quizzes") return pathname === href || pathname.startsWith(`${href}/`);
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
    <aside className={`desktop-sidebar${open ? " open" : ""}`} aria-label="Main" aria-hidden={!open}>
      <div className="side-head">
        <Link href="/dashboard" className="side-brand no-underline">
          <BrandMark />
          <span className="brand-word">Ollin</span>
        </Link>
        <button type="button" className="icon-btn side-close" onClick={onClose} aria-label="Hide menu">
          <X className="w-[18px] h-[18px]" />
        </button>
      </div>

      <Link href="/dashboard/create" className="side-cta no-underline">
        <Plus className="w-4 h-4" />
        Create a quiz
      </Link>

      <nav className="side-group" aria-label="Study">
        <p className="side-label">Study</p>
        {mainItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`side-link no-underline${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <Link href="/join" className="side-link no-underline">
          <LogIn className="w-[18px] h-[18px]" />
          <span>Join a quiz</span>
        </Link>
      </nav>

      <nav className="side-group" aria-label="Account">
        <p className="side-label">Account</p>
        {accountItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`side-link no-underline${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span>{item.label}</span>
              {item.href === "/dashboard/notifications" && unreadCount > 0 && (
                <span className="side-dot" aria-label={`${unreadCount} unread`} />
              )}
            </Link>
          );
        })}
      </nav>
    </aside>
    {!open && (
      <button type="button" className="icon-btn side-toggle" onClick={onOpen} aria-label="Show menu">
        <Menu className="w-[18px] h-[18px]" />
      </button>
    )}
    </>
  );
}
