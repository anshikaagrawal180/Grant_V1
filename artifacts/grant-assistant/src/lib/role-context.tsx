import { createContext, useContext, useState, useEffect, type ReactNode } from "react";

export type AppRole = "applicant" | "reviewer";

interface RoleContextValue {
  role: AppRole;
  setRole: (r: AppRole) => void;
  isReviewer: boolean;
}

const RoleContext = createContext<RoleContextValue>({
  role: "applicant",
  setRole: () => {},
  isReviewer: false,
});

const STORAGE_KEY = "gams_role";

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<AppRole>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored === "reviewer" ? "reviewer" : "applicant";
    } catch {
      return "applicant";
    }
  });

  const setRole = (r: AppRole) => {
    setRoleState(r);
    try { localStorage.setItem(STORAGE_KEY, r); } catch { /* ignore */ }
  };

  return (
    <RoleContext.Provider value={{ role, setRole, isReviewer: role === "reviewer" }}>
      {children}
    </RoleContext.Provider>
  );
}

export function useRole() {
  return useContext(RoleContext);
}
