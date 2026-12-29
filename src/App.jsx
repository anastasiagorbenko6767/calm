import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import Companion from "./components/Companion";
import {useAlerts} from "./components/Alerts";
import {StoryLink} from "./components/Stories";
import Feed from "./pages/Feed";
import {Notifications} from "./pages/Messages";
import Messages from "./pages/Messages";
import { Feedback } from "./components/ClubUI";
import Header from "./components/Header";
import ScrollToTop from "./components/ScrollToTop";
import Home from "./pages/Home";
import People from "./pages/People";
import {RunQuiz} from "./pages/Fun";
import Fun from "./pages/Fun";
import Play from "./pages/Play";
import Admin from "./pages/Admin";
import Tests from "./pages/Tests";
import Quiz from "./pages/Quiz";
import Profile from "./pages/Profile";
import Login from "./pages/Login";
import Forgot from "./pages/Forgot";
import Reset from "./pages/Reset";
import Verify from "./pages/Verify";
import {Achievements} from "./components/PondGames";
import Chat from "./pages/Chat";
import Forum from "./pages/Forum";
import Journal from "./pages/Journal";
import { useAuth } from "./auth";
import { dailyVisit } from "./api";
import useLocalDay from "./hooks/useLocalDay";

function Page({accountKey}) {
  const {pathname}=useLocation();
  const preference="calm:companion:"+(accountKey==="null"?"guest":accountKey);
  const [walking,setWalking]=useState(()=>{
    try{return localStorage.getItem(preference)!=="off";}catch{return true;}
  });
  function toggleCompanion(){
    setWalking(!walking);
    try{localStorage.setItem(preference,walking?"off":"on");}catch{}
  }
  return <>
    <div key={pathname} className="page-transition">
      <Outlet context={{walking,toggleCompanion}}/>
    </div>
    {walking && !/^\/(chat|messages\/[^/]+)\/?$/i.test(pathname) && <Companion/>}
  </>;
}

function Layout() {
  const location = useLocation();
  const { user } = useAuth();
  useAlerts(user);
  const accountKey = user?.id ?? String(user);
  const day = useLocalDay();
  useEffect(() => {
    if (!user?.id) return;
    const record = () => { if (!document.hidden) dailyVisit().catch(() => {}); };
    record();
    document.addEventListener("visibilitychange", record);
    window.addEventListener("focus", record);
    window.addEventListener("online", record);
    return () => {
      document.removeEventListener("visibilitychange", record);
      window.removeEventListener("focus", record);
      window.removeEventListener("online", record);
    };
  }, [user?.id, day]);
  const pageRef = useRef(null);
  useEffect(() => {
    if (!pageRef.current || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("reveal-visible");
          observer.unobserve(entry.target);
        }
      }
    }, { threshold: 0.05 });
    const cards = pageRef.current.querySelectorAll(".test, .psych-card, .home .activity, .home .discover a, .meadow > button");
    for (const card of cards) {
      card.classList.add("reveal-on-scroll");
      observer.observe(card);
    }
    return () => {
      observer.disconnect();
      for (const card of cards) card.classList.remove("reveal-on-scroll", "reveal-visible");
    };
  }, [location.pathname, accountKey]);
  return (
    <>
      <ScrollToTop />
      <Header key={accountKey}/>
      <div ref={pageRef}>
        <Page key={accountKey} accountKey={accountKey}/>
      </div>
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/tests" element={<Tests />} />
        <Route path="/fun/run/:testId" element={<RunQuiz/>}/>
        <Route path="/fun/:authorId?" element={<Fun />} />
        <Route path="/notifications" element={<Notifications/>}/><Route path="/contacts" element={<Navigate to="/messages?new=1" replace/>}/>
        <Route path="/messages/:id?" element={<Messages />} />
        <Route path="/feed/story/:storyId" element={<StoryLink/>}/>
        <Route path="/feed" element={<Feed />} />
        <Route path="/feed/new" element={<Feed />} />
        <Route path="/feed/saved" element={<Feed />} />
        <Route path="/feed/author/:owner" element={<Feed />} />
        <Route path="/feed/post/:postId" element={<Feed />} />
        <Route path="/play" element={<Play />} />
        <Route path="/people" element={<People />} />
        <Route path="/feedback" element={<Feedback />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/tests/:slug" element={<Quiz />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/reset" element={<Reset />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/chat" element={<Chat />} />
        <Route path="/forum" element={<Forum />} />
        <Route path="/forum/:id" element={<Forum />} />
        <Route path="/journal" element={<Journal />} />
        <Route path="/results" element={<Navigate to="/profile" replace />} />
        <Route path="/achievements" element={<Achievements/>}/>
        <Route path="/psychology/*" element={<Navigate to="/" replace/>}/>
      </Route>
    </Routes>
  );
}
