import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { userSettingsAPI } from "../services/userSettingsAPI";
import { getSetupProfile } from "../services/setupWizardAPI";
import { isTokenExpired } from "../services/apiClient";
import { getAuthToken } from "../utils/authStorage";
import {
  applyPrimaryColorToDOM,
  normalizeHex,
  DEFAULT_PRIMARY_THEME_COLOR,
  THEME_COLOR_PRESETS,
} from "../utils/themeColorUtils";

const ThemeContext = createContext();

export const THEME_MODES = {
  LIGHT: "light",
  DARK: "dark",
  SYSTEM: "system",
};

export const ThemeProvider = ({ children }) => {
  const [theme, setThemeState] = useState(() => {
    try {
      const savedTheme = localStorage.getItem("theme");
      if (savedTheme && ["light", "dark", "system"].includes(savedTheme)) {
        return savedTheme;
      }
    } catch (e) {
      console.error("Failed to read theme from localStorage", e);
    }
    return THEME_MODES.LIGHT;
  });

  const [primaryColor, setPrimaryColorState] = useState(() => {
    try {
      const savedColor = localStorage.getItem("primaryThemeColor");
      if (savedColor) {
        return normalizeHex(savedColor);
      }
    } catch (e) {
      console.error("Failed to read primaryThemeColor from localStorage", e);
    }
    return DEFAULT_PRIMARY_THEME_COLOR;
  });

  const [schoolLogo, setSchoolLogoState] = useState(() => {
    try {
      return localStorage.getItem("schoolLogo") || "";
    } catch (e) {
      return "";
    }
  });

  const [schoolName, setSchoolNameState] = useState(() => {
    try {
      return localStorage.getItem("schoolName") || "";
    } catch (e) {
      return "";
    }
  });

  const getSystemTheme = useCallback(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return "light";
  }, []);

  const [resolvedTheme, setResolvedTheme] = useState(() => {
    const initialTheme = localStorage.getItem("theme") || THEME_MODES.LIGHT;
    if (initialTheme === THEME_MODES.SYSTEM) {
      if (typeof window !== "undefined" && window.matchMedia) {
        return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      }
      return "light";
    }
    return initialTheme === THEME_MODES.DARK ? "dark" : "light";
  });

  // Apply class and color-scheme to document.documentElement
  const applyThemeToDOM = useCallback((currentTheme) => {
    if (typeof document === "undefined") return;

    const root = document.documentElement;
    let effective = "light";

    if (currentTheme === THEME_MODES.DARK) {
      effective = "dark";
    } else if (currentTheme === THEME_MODES.SYSTEM) {
      effective = getSystemTheme();
    } else {
      effective = "light";
    }

    if (effective === "dark") {
      root.classList.add("dark");
      root.style.colorScheme = "dark";
      root.setAttribute("data-theme", "dark");
    } else {
      root.classList.remove("dark");
      root.style.colorScheme = "light";
      root.setAttribute("data-theme", "light");
    }

    setResolvedTheme(effective);
  }, [getSystemTheme]);

  // Set and persist theme mode (light/dark/system)
  const setTheme = useCallback((newTheme) => {
    if (!["light", "dark", "system"].includes(newTheme)) return;

    setThemeState(newTheme);
    try {
      localStorage.setItem("theme", newTheme);
      
      // Also sync into preferences object in localStorage if present
      const savedPrefs = localStorage.getItem("preferences");
      if (savedPrefs) {
        try {
          const parsed = JSON.parse(savedPrefs);
          parsed.theme = newTheme;
          localStorage.setItem("preferences", JSON.stringify(parsed));
        } catch (err) {}
      }
    } catch (e) {
      console.error("Failed to save theme to localStorage", e);
    }

    applyThemeToDOM(newTheme);
  }, [applyThemeToDOM]);

  // Set and persist primary theme color
  const setPrimaryColor = useCallback((newColor) => {
    const normalized = normalizeHex(newColor);
    setPrimaryColorState(normalized);
    try {
      localStorage.setItem("primaryThemeColor", normalized);
    } catch (e) {
      console.error("Failed to save primaryThemeColor to localStorage", e);
    }
    applyPrimaryColorToDOM(normalized);
  }, []);

  const setSchoolBranding = useCallback(({ logo, name } = {}) => {
    if (logo !== undefined) {
      const nextLogo = logo || "";
      setSchoolLogoState(nextLogo);
      try {
        if (nextLogo) localStorage.setItem("schoolLogo", nextLogo);
        else localStorage.removeItem("schoolLogo");
      } catch (e) {
        console.error("Failed to save schoolLogo to localStorage", e);
      }
    }
    if (name !== undefined) {
      const nextName = name || "";
      setSchoolNameState(nextName);
      try {
        if (nextName) localStorage.setItem("schoolName", nextName);
        else localStorage.removeItem("schoolName");
      } catch (e) {
        console.error("Failed to save schoolName to localStorage", e);
      }
    }
  }, []);

  // Apply theme mode on mount and when theme state changes
  useEffect(() => {
    applyThemeToDOM(theme);
  }, [theme, applyThemeToDOM]);

  // Apply primary color on mount and when primaryColor state changes
  useEffect(() => {
    applyPrimaryColorToDOM(primaryColor);
  }, [primaryColor]);

  // Listen for OS system theme changes
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const handleSystemThemeChange = (e) => {
      if (theme === THEME_MODES.SYSTEM) {
        const effective = e.matches ? "dark" : "light";
        const root = document.documentElement;
        if (effective === "dark") {
          root.classList.add("dark");
          root.style.colorScheme = "dark";
          root.setAttribute("data-theme", "dark");
        } else {
          root.classList.remove("dark");
          root.style.colorScheme = "light";
          root.setAttribute("data-theme", "light");
        }
        setResolvedTheme(effective);
      }
    };

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener("change", handleSystemThemeChange);
    } else if (mediaQuery.addListener) {
      mediaQuery.addListener(handleSystemThemeChange);
    }

    return () => {
      if (mediaQuery.removeEventListener) {
        mediaQuery.removeEventListener("change", handleSystemThemeChange);
      } else if (mediaQuery.removeListener) {
        mediaQuery.removeListener(handleSystemThemeChange);
      }
    };
  }, [theme]);

  // Sync with user settings and organization setup profile on initial load if logged in
  useEffect(() => {
    const token = getAuthToken();
    if (!token || isTokenExpired(token)) return;

    let isMounted = true;

    // 1. Fetch user theme preference
    userSettingsAPI
      .getSettings()
      .then((settings) => {
        if (!isMounted) return;
        if (settings?.preferences?.theme) {
          const apiTheme = settings.preferences.theme;
          if (["light", "dark", "system"].includes(apiTheme)) {
            setThemeState((prev) => (prev === apiTheme ? prev : apiTheme));
            localStorage.setItem("theme", apiTheme);
            applyThemeToDOM(apiTheme);
          }
        }
      })
      .catch(() => {
        // Silently catch to not disrupt unauthenticated or offline states
      });

    // 2. Fetch organization setup profile for branding (color/logo/name)
    getSetupProfile()
      .then((res) => {
        if (!isMounted) return;
        const data = res?.data || {};
        if (data.primaryThemeColor) {
          const color = normalizeHex(data.primaryThemeColor);
          setPrimaryColorState((prev) => (prev === color ? prev : color));
          localStorage.setItem("primaryThemeColor", color);
          applyPrimaryColorToDOM(color);
        }
        if (data.schoolLogo !== undefined) {
          const logo = data.schoolLogo || "";
          setSchoolLogoState(logo);
          try {
            if (logo) localStorage.setItem("schoolLogo", logo);
            else localStorage.removeItem("schoolLogo");
          } catch (e) {}
        }
        if (data.schoolName !== undefined) {
          const name = data.schoolName || "";
          setSchoolNameState(name);
          try {
            if (name) localStorage.setItem("schoolName", name);
            else localStorage.removeItem("schoolName");
          } catch (e) {}
        }
      })
      .catch(() => {
        // Silently catch for non-superadmin or unauthenticated
      });

    return () => {
      isMounted = false;
    };
  }, [applyThemeToDOM]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        resolvedTheme,
        setTheme,
        applyTheme: applyThemeToDOM,
        isDark: resolvedTheme === "dark",
        primaryColor,
        setPrimaryColor,
        applyPrimaryColor: applyPrimaryColorToDOM,
        colorPresets: THEME_COLOR_PRESETS,
        schoolLogo,
        schoolName,
        setSchoolBranding,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};

export default ThemeContext;
