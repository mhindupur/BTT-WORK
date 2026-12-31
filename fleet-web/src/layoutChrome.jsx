import { createContext, useContext, useMemo, useState } from "react";

const LayoutChromeContext = createContext({
  sidebarCollapsed: false,
  setSidebarCollapsed: () => {},
  toggleSidebar: () => {},
});

export function LayoutChromeProvider({ children }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const value = useMemo(
    () => ({
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebar: () => setSidebarCollapsed((v) => !v),
    }),
    [sidebarCollapsed]
  );
  return <LayoutChromeContext.Provider value={value}>{children}</LayoutChromeContext.Provider>;
}

export function useLayoutChrome() {
  return useContext(LayoutChromeContext);
}
