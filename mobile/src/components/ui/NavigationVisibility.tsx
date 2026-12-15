import { createContext, ReactNode, useContext, useMemo, useState } from 'react';

type NavigationVisibility = {
  hidden: boolean;
  setHidden: (hidden: boolean) => void;
};

const NavigationVisibilityContext = createContext<NavigationVisibility>({ hidden: false, setHidden: () => {} });

export function NavigationVisibilityProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(false);
  const value = useMemo(() => ({ hidden, setHidden }), [hidden]);
  return <NavigationVisibilityContext.Provider value={value}>{children}</NavigationVisibilityContext.Provider>;
}

export function useNavigationVisibility() {
  return useContext(NavigationVisibilityContext);
}
