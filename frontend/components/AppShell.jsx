"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, ClipboardCheck, LayoutDashboard, LogOut, Users, Columns3, ContactRound, Wifi, WifiOff, PanelLeftClose, PanelLeftOpen, Menu, X } from "lucide-react";
import { useConnectivityMode } from "./ConnectivityMode";

const SIDEBAR_STORAGE_KEY = "solar_sidebar_collapsed";

const navigation = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/scrutiny", label: "New Scrutiny", icon: ClipboardCheck },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/associates", label: "Associates", icon: ContactRound },
  { href: "/board", label: "Agile Board", icon: Columns3 },
];

export default function AppShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isOffline, toggleMode } = useConnectivityMode();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const compactSidebar = isCollapsed && !isMobileMenuOpen;

  useEffect(() => {
    setIsCollapsed(localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true");
  }, []);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  function toggleSidebar() {
    setIsCollapsed((collapsed) => {
      const next = !collapsed;
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      return next;
    });
  }

  function logout() {
    localStorage.removeItem("solar_token");
    router.push("/login");
  }
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="no-print relative z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-3 md:hidden">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setIsMobileMenuOpen(true)} aria-label="Open navigation" aria-expanded={isMobileMenuOpen} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
            <Menu size={20} />
          </button>
          <span className="text-sm font-semibold text-slate-900">Solar Scrutiny</span>
        </div>
        <span className={`text-xs font-medium ${isOffline ? "text-amber-800" : "text-emerald-800"}`}>{isOffline ? "Offline" : "Online"}</span>
      </header>
      {isMobileMenuOpen && (
        <button type="button" onClick={() => setIsMobileMenuOpen(false)} aria-label="Close navigation" className="no-print fixed inset-0 z-30 bg-slate-950/40 md:hidden" />
      )}
      <aside className={`no-print fixed inset-y-0 left-0 z-40 w-64 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 ${isCollapsed ? "md:w-20" : "md:w-64"} ${isMobileMenuOpen ? "flex shadow-xl" : "hidden md:flex"}`}>
        <div className={`flex h-16 items-center justify-between border-b border-slate-100 ${compactSidebar ? "px-2" : "px-4"}`}>
          <div className={`flex items-center justify-center rounded-lg bg-amber-500 text-white ${compactSidebar ? "h-8 w-8" : "h-9 w-9"}`}>
            <BarChart3 size={20} />
          </div>
          {!compactSidebar && <div className="ml-3 mr-auto">
            <p className="font-semibold text-slate-900">Solar Scrutiny</p>
            <p className="text-xs text-slate-500">{isOffline ? "Offline preview" : "Document review"}</p>
          </div>}
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`hidden rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 md:block ${compactSidebar ? "p-1.5" : "ml-2 p-2"}`}
          >
            {isCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
          <button type="button" onClick={() => setIsMobileMenuOpen(false)} aria-label="Close navigation" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden">
            <X size={18} />
          </button>
        </div>
        <div className={`border-b border-slate-100 ${compactSidebar ? "p-2" : "p-3"}`}>
          <button
            type="button"
            onClick={() => { toggleMode(); setIsMobileMenuOpen(false); }}
            aria-pressed={isOffline}
            aria-label={isOffline ? "Offline mode. Switch to online mode" : "Online mode. Switch to offline mode"}
            title={isOffline ? "Offline mode — switch to online" : "Online mode — switch to offline"}
            className={`flex w-full items-center rounded-lg border py-2 text-sm font-medium ${compactSidebar ? "justify-center px-2" : "justify-between px-3"} ${isOffline ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
          >
            {compactSidebar ? (isOffline ? <WifiOff size={17} /> : <Wifi size={17} />) : <>
              <span className="flex items-center">{isOffline ? <WifiOff size={16} className="mr-2" /> : <Wifi size={16} className="mr-2" />}{isOffline ? "Offline mode" : "Online mode"}</span>
              <span className="text-xs underline">{isOffline ? "Go online" : "Go offline"}</span>
            </>}
          </button>
          {isOffline && !compactSidebar && <p className="mt-2 px-1 text-xs text-amber-800">Local records work here; server features stay disabled.</p>}
        </div>
        <nav className={`flex-1 space-y-1 overflow-y-auto ${compactSidebar ? "p-2" : "p-3"}`}>
          {navigation.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setIsMobileMenuOpen(false)}
              title={compactSidebar ? label : undefined}
              aria-label={compactSidebar ? label : undefined}
              className={`flex items-center rounded-lg py-2.5 text-sm font-medium ${compactSidebar ? "justify-center px-2" : "px-3"} ${pathname.startsWith(href) ? "bg-amber-50 text-amber-700" : "text-slate-600 hover:bg-slate-50"}`}
            >
              <Icon size={18} className={compactSidebar ? "" : "mr-3"} />{!compactSidebar && label}
            </Link>
          ))}
        </nav>
        <div className={`border-t border-slate-100 ${compactSidebar ? "p-2" : "p-3"}`}>
          <button onClick={logout} title={compactSidebar ? "Sign out" : undefined} aria-label={compactSidebar ? "Sign out" : undefined} className={`flex items-center rounded-lg py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 ${compactSidebar ? "w-full justify-center px-2" : "w-full px-3"}`}>
            <LogOut size={18} className={compactSidebar ? "" : "mr-3"} />{!compactSidebar && "Sign out"}
          </button>
        </div>
      </aside>
      <main className={`print-main ml-0 min-h-[calc(100dvh-3.5rem)] transition-[margin] duration-200 ${isCollapsed ? "md:ml-20" : "md:ml-64"} md:min-h-screen`}>{children}</main>
    </div>
  );
}
