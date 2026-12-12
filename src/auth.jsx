import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { fetchMe } from "./api";

// user: undefined - ещё загружаем, null - гость, объект - вошедший пользователь
const AuthContext = createContext({ user: null, setUser: () => {} });

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    // У старой общей истории нет владельца, поэтому её нельзя переносить в профиль.
    try {
      localStorage.removeItem("calm_qualm_chats_v1");
      localStorage.removeItem("calm_qualm_active_v1");
    } catch { /* Хранилище недоступно. */ }
    fetchMe()
      .then((r) => setUser(r.user))
      .catch(() => setUser(null));
  }, []);

  const value = useMemo(() => ({ user, setUser }), [user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
