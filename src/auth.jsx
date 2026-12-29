import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { fetchMe } from "./api";

// user: undefined - ещё загружаем, null - гость, объект - вошедший пользователь
const AuthContext = createContext({ user: null, setUser: () => {} });

export function AuthProvider({ children }) {
  const [user, update] = useState(undefined);

  useEffect(() => {
    // У старой общей истории нет владельца, поэтому её нельзя переносить в профиль.
    try {
      localStorage.removeItem("calm_qualm_chats_v1");
      localStorage.removeItem("calm_qualm_active_v1");
    } catch { /* Хранилище недоступно. */ }
    let active=true;
    fetchMe().then(r=>{if(active)update(r.user);}).catch(()=>{if(active)update(null);});
    // A cookie is shared by tabs. Discard mounted private screens on account changes.
    function changed(e){if(e.key==="calm:identity")window.location.replace("/");}
    window.addEventListener("storage",changed);
    return ()=>{active=false;window.removeEventListener("storage",changed);};
  }, []);

  const value = useMemo(() => ({ user, setUser(next){
    if(user?.id!==next?.id){
      try{localStorage.setItem("calm:identity",String(Date.now()));}catch{}
    }
    update(next);
  }}), [user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
