import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import BrandMark from "../components/BrandMark";
import BttCornerLogo from "../components/BttCornerLogo";
import { useAuth } from "../authContext";
import { LayoutChromeProvider, useLayoutChrome } from "../layoutChrome";

const iconCls = "w-[18px] h-[18px] shrink-0 opacity-90";

function Icon({ children }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={iconCls}
      aria-hidden
    >
      {children}
    </svg>
  );
}

const NAV = [
  {
    to: "/admin",
    end: true,
    label: "Dashboard",
    icon: (
      <Icon>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </Icon>
    ),
  },
  {
    to: "/admin/clients",
    label: "Sites",
    icon: (
      <Icon>
        <path d="M3 21h18" />
        <path d="M5 21V7l7-4 7 4v14" />
        <path d="M9 21v-6h6v6" />
      </Icon>
    ),
  },
  {
    to: "/admin/vehicles",
    label: "Vehicles",
    icon: (
      <Icon>
        <path d="M5 17h14v-5l-1.5-4.5A2 2 0 0015.6 6H8.4a2 2 0 00-1.9 1.5L5 12v5z" />
        <circle cx="7.5" cy="17.5" r="1.5" />
        <circle cx="16.5" cy="17.5" r="1.5" />
      </Icon>
    ),
  },
  {
    to: "/admin/vehicle-approvals",
    label: "Vehicle approvals",
    icon: (
      <Icon>
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
      </Icon>
    ),
  },
  {
    to: "/admin/account-managers",
    label: "Account Managers",
    icon: (
      <Icon>
        <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 00-3-3.87" />
        <path d="M16 3.13a4 4 0 010 7.75" />
      </Icon>
    ),
  },
  {
    to: "/admin/vehicle-types",
    label: "Vehicle types",
    icon: (
      <Icon>
        <path d="M4 7h16" />
        <path d="M4 12h16" />
        <path d="M4 17h10" />
      </Icon>
    ),
  },
  {
    to: "/admin/gps-vendors",
    label: "GPS systems",
    icon: (
      <Icon>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v2" />
        <path d="M12 20v2" />
        <path d="M4.93 4.93l1.41 1.41" />
        <path d="M17.66 17.66l1.41 1.41" />
        <path d="M2 12h2" />
        <path d="M20 12h2" />
        <path d="M4.93 19.07l1.41-1.41" />
        <path d="M17.66 6.34l1.41-1.41" />
      </Icon>
    ),
  },
  // Inbox-style admin notifications page hidden — Doc reminders renamed to Notifications.
  // {
  //   to: "/admin/notifications",
  //   label: "Notifications",
  //   icon: (
  //     <Icon>
  //       <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
  //       <path d="M13.73 21a2 2 0 01-3.46 0" />
  //     </Icon>
  //   ),
  // },
  {
    to: "/admin/expiry-reminders",
    label: "Notifications",
    icon: (
      <Icon>
        <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 01-3.46 0" />
      </Icon>
    ),
  },
  {
    to: "/admin/indents",
    label: "Indents",
    icon: (
      <Icon>
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
        <path d="M14 2v6h6" />
        <path d="M8 13h8" />
        <path d="M8 17h5" />
      </Icon>
    ),
  },
  {
    to: "/admin/indent-series",
    label: "Indent series",
    icon: (
      <Icon>
        <path d="M8 6h13" />
        <path d="M8 12h13" />
        <path d="M8 18h13" />
        <path d="M3 6h.01" />
        <path d="M3 12h.01" />
        <path d="M3 18h.01" />
      </Icon>
    ),
  },
  {
    to: "/admin/fuel",
    label: "Fuel Recon",
    icon: (
      <Icon>
        <path d="M3 22h12" />
        <path d="M5 22V9l5-5 5 5v13" />
        <path d="M14 11h4l2 3v8" />
        <path d="M9 22v-4" />
      </Icon>
    ),
  },
  {
    to: "/admin/payments",
    label: "Payments",
    icon: (
      <Icon>
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M2 10h20" />
        <path d="M6 15h4" />
      </Icon>
    ),
  },
];

const linkCls = ({ isActive }) =>
  `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition whitespace-nowrap ${
    isActive ? "bg-white/15 font-medium text-white shadow-sm" : "text-slate-200/90 hover:bg-white/8 hover:text-white"
  }`;

function AdminShell() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const { sidebarCollapsed, toggleSidebar } = useLayoutChrome();
  return (
    <div className="h-[100dvh] min-h-0 flex flex-col md:flex-row overflow-hidden">
      <aside
        className={`w-full bg-btt-navy text-slate-100 flex flex-col md:shrink-0 md:h-full border-b md:border-b-0 transition-[width] ${
          sidebarCollapsed ? "md:w-14" : "md:w-60"
        }`}
      >
        <div className="px-3 py-3 border-b border-white/10 shrink-0 bg-white flex items-center justify-between gap-2 min-h-[72px]">
          <div className={`min-w-0 flex-1 ${sidebarCollapsed ? "md:hidden" : ""}`}>
            <BrandMark variant="compact" className="w-full" />
            <div className="mt-1 text-[11px] font-semibold text-btt-navy/80">Admin</div>
          </div>
          <button
            type="button"
            className="hidden md:inline-flex px-2 py-1 rounded border text-[11px] font-semibold text-btt-navy"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? "Expand menu" : "Hide menu"}
          >
            {sidebarCollapsed ? "»" : "«"}
          </button>
          <button
            type="button"
            className="md:hidden px-3 py-1.5 rounded-lg border text-xs font-semibold text-btt-navy"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>
        <nav
          className={`${menuOpen ? "flex" : "hidden"} md:flex p-2 flex-row md:flex-col gap-1 overflow-x-auto md:overflow-y-auto md:flex-1 min-h-0 ${
            sidebarCollapsed ? "md:items-center" : ""
          }`}
          onClick={() => setMenuOpen(false)}
        >
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={linkCls} title={item.label}>
              {item.icon}
              <span className={sidebarCollapsed ? "md:hidden" : ""}>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className={`hidden md:block shrink-0 p-4 text-xs border-t border-white/10 bg-btt-blueDark ${sidebarCollapsed ? "md:px-2" : ""}`}>
          {!sidebarCollapsed ? <div className="truncate opacity-80">{user?.email}</div> : null}
          <button type="button" onClick={logout} className="mt-2 text-btt-mist hover:underline">
            {sidebarCollapsed ? "⎋" : "Log out"}
          </button>
        </div>
        <div className="md:hidden shrink-0 px-3 py-2 text-xs border-t border-white/10 flex items-center justify-between gap-2">
          <span className="truncate opacity-80">{user?.email}</span>
          <button type="button" onClick={logout} className="text-btt-mist underline shrink-0">
            Log out
          </button>
        </div>
      </aside>
      <main className="flex-1 min-h-0 min-w-0 overflow-auto bg-btt-soft">
        <div className="sticky top-0 z-30 flex justify-end items-center px-4 sm:px-6 py-2 min-h-[3.25rem] bg-[#f4f8fb] border-b border-slate-200">
          <BttCornerLogo />
        </div>
        <div className="px-4 sm:px-6 pb-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export default function AdminLayout() {
  return (
    <LayoutChromeProvider>
      <AdminShell />
    </LayoutChromeProvider>
  );
}
