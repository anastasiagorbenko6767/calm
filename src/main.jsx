import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import AppGate from "./components/AppGate";
import App from "./App.jsx";
import { AuthProvider } from "./auth";
import "./styles/theme.css";
import "./styles/navigation.css";
import "./styles/club.css";
import "./styles/qualm-actions.css";
import "./styles/update.css";
import "./styles/moments.css";
import "./styles/feed.css";
import "./styles/spring.css";
import "./styles/lagoon.css";
import "./styles/lotus.css";
import "./styles/moon.css";
import "./styles/grove.css";
import "./styles/night.css";
import "./styles/glow.css";
import "./styles/replies.css";
import "./styles/depth.css";

// The first screen must render even when Google Fonts is unreachable.
const fonts=document.createElement("link");
fonts.rel="stylesheet";
fonts.href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&family=Source+Code+Pro:wght@300;400;600;700&display=swap";
requestAnimationFrame(()=>document.head.appendChild(fonts));

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <AppGate><App /></AppGate>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
