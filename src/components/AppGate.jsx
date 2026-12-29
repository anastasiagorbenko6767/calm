import {failure} from "./Failure";
import { createContext,useContext,useEffect,useRef,useState } from "react";
import { useLocation,useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBookOpen,faCommentDots,faLock,faSeedling,faCheck } from "@fortawesome/free-solid-svg-icons";
import { useAuth } from "../auth";
import { pinEnabled,verifyPin,setPin,watchPin } from "../lib/appPin";
import Qualm from "./Qualm";
import "../styles/entry.css";

const lockContext=createContext(null);
export const useAppLocked=()=>useContext(lockContext)?.locked??false;
const welcomeKey="calm:welcome:v1";
const faces=["okay","good","amazing","good"];

function Splash(){
  const [index,setIndex]=useState(0);
  useEffect(()=>{
    if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const timer=setInterval(()=>setIndex(i=>(i+1)%faces.length),490);
    return ()=>clearInterval(timer);
  },[]);
  return <main className="entry splash" role="status" aria-label="Загружаем Calm">
    <div className="splash-mark"><div className="splash-friend" key={index}><Qualm face={faces[index]}/></div></div>
    <div className="splash-label">Calm<div className="loading-dots"><i/><i/><i/></div></div>
  </main>;
}

function Code({value,onChange,label}){
  return <label className="pin-label">{label}
    <input required type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off"
      value={value} onChange={e=>onChange(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="6 цифр"/>
  </label>;
}

export function PinSettings(){
  const {enabled,update}=useContext(lockContext);
  const [old,setOld]=useState("");
  const [next,setNext]=useState("");
  const [again,setAgain]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState("");
  async function save(disable){
    if(busy)return;
    setError("");setSaved("");
    if(!disable && next!==again){setError("Коды не совпали. Повтори новый PIN.");return;}
    setBusy(true);
    try{
      await setPin(old,disable?null:next);
      update(!disable);
      setOld("");setNext("");setAgain("");
      setSaved(disable?"Вход без PIN включён.":"PIN сохранён на этом устройстве.");
    }catch(e){setError(failure(e));}
    finally{setBusy(false);}
  }
  return <form className="flow pin-settings" onSubmit={e=>{e.preventDefault();save(false);}}>
    <p>Шесть цифр для открытия Calm на этом устройстве. Код действует и после сворачивания, у дневника остаётся собственный PIN.</p>
    {saved&&<strong role="status">{saved}</strong>}
    {enabled&&<Code label="Текущий PIN" value={old} onChange={setOld}/>}
    <Code label={enabled?"Новый PIN":"Придумай PIN"} value={next} onChange={setNext}/>
    <Code label="Повтори PIN" value={again} onChange={setAgain}/>
    {error&&<p role="alert">{error}</p>}
    <div className="actions">
      <button className="action" disabled={busy||(enabled&&old.length!==6)||next.length!==6||again.length!==6}>{enabled?"Сменить PIN":"Включить PIN"}</button>
      {enabled&&<button type="button" className="soft" disabled={busy||old.length!==6} onClick={()=>save(true)}>Отключить PIN</button>}
    </div>
    <small>Запомни код. Для сброса забытого PIN потребуется очистить данные приложения и заново войти в аккаунт.</small>
  </form>;
}

function Welcome({finish}){
  const {user}=useAuth();
  const {enabled}=useContext(lockContext);
  const [setup,setSetup]=useState(false);
  useEffect(()=>{if(enabled)setSetup(false);},[enabled]);
  return <main className="entry welcome">
    <section className="welcome-body">
      <div className="welcome-mark"><Qualm face="good" flower/></div>
      <h1>Привет, я Квалм!</h1>
      <p>Добро пожаловать в Calm</p>
      <div className="intro-panel">
        {[
          [faCommentDots,"Давай поговорим","Расскажи мне, как прошёл твой день."],
          [faBookOpen,"Веди дневник","Отмечай настроение и собирай фразы дня."],
          [faSeedling,"Исследуй себя","Проходи тесты, пробуй практики и общайся на форуме."]
        ].map(([icon,title,text])=><div key={title}><FontAwesomeIcon icon={icon}/><span><b>{title}</b>{text}</span></div>)}
      </div>
      <button className="welcome-lock" aria-expanded={setup} onClick={()=>setSetup(!setup)}>
        <FontAwesomeIcon icon={enabled?faCheck:faLock}/> {enabled?"PIN для входа настроен":"Задать PIN для входа (по желанию)"}
      </button>
      {setup&&<div className="sheet"><PinSettings/></div>}
      {user?<button className="welcome-go" onClick={()=>finish("/")}>Открыть Calm</button>:<>
        <button className="welcome-go" onClick={()=>finish("/login?mode=register")}>Зарегистрироваться</button>
        <div className="entry-links"><button onClick={()=>finish("/login")}>Уже есть аккаунт</button><button onClick={()=>finish("/")}>Пропустить</button></div>
      </>}
    </section>
  </main>;
}

function Unlock({onUnlock}){
  const [pin,setValue]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function submit(e){
    e.preventDefault();
    if(busy)return;
    setBusy(true);setError("");
    try{await verifyPin(pin);if(!document.hidden)onUnlock();}
    catch(e){setError(failure(e));}
    finally{setBusy(false);setValue("");}
  }
  return <main className="entry unlock">
    <form className="sheet flow" onSubmit={submit}>
      <Qualm face="okay"/>
      <h1>Вход в Calm</h1>
      <Code label="PIN приложения" value={pin} onChange={setValue}/>
      {error&&<p role="alert">{error}</p>}
      <button className="action" disabled={busy||pin.length!==6}>{busy?"Проверяю…":"Открыть"}</button>
      <small>Введи шесть цифр для входа на этом устройстве.</small>
    </form>
  </main>;
}

function initialPin(){
  try{return pinEnabled();}catch{return false;}
}
function firstVisit(){
  try{return !localStorage.getItem(welcomeKey);}catch{return false;}
}

export default function AppGate({children}){
  const navigate=useNavigate();
  const {pathname}=useLocation();
  const [loading,setLoading]=useState(true);
  const [welcome,setWelcome]=useState(()=>pathname==="/"&&firstVisit());
  const [enabled,update]=useState(initialPin);
  const [locked,setLocked]=useState(enabled);
  const mounted=useRef(false);
  useEffect(()=>{
    const timer=setTimeout(()=>setLoading(false),matchMedia("(prefers-reduced-motion: reduce)").matches?300:1520);
    return ()=>clearTimeout(timer);
  },[]);
  useEffect(()=>watchPin(active=>{update(active);setLocked(active);}),[]);
  useEffect(()=>{
    if(!enabled)return;
    const hide=()=>{
      document.body.classList.add("pin-covered");
      setLocked(true);
    };
    let away=0;
    const check=()=>{
      if(document.hidden){away=Date.now();document.body.classList.add("pin-covered");}
      else if(away){
        const grace=localStorage.getItem("calm:grace")==="yes"?60000:0;
        if(Date.now()-away>=grace)hide();
        else if(!document.querySelector(".unlock"))document.body.classList.remove("pin-covered");
        away=0;
      }
    };
    document.addEventListener("visibilitychange",check);
    window.addEventListener("pagehide",hide);
    check();
    return ()=>{
      document.removeEventListener("visibilitychange",check);
      window.removeEventListener("pagehide",hide);
      document.body.classList.remove("pin-covered");
    };
  },[enabled]);
  useEffect(()=>{
    document.body.classList.toggle("pin-covered",locked);
    if(!locked)window.dispatchEvent(new Event("resize"));
  },[locked]);
  function finish(path){
    try{localStorage.setItem(welcomeKey,"seen");}catch{}
    setWelcome(false);
    navigate(path,{replace:true});
  }
  if(loading)return <Splash/>;
  if(!locked&&!welcome)mounted.current=true;
  return <lockContext.Provider value={{enabled,update,locked}}>
    {locked&&<Unlock onUnlock={()=>setLocked(false)}/>}
    {welcome&&!locked&&<Welcome finish={finish}/>}
    {mounted.current&&<div className="unlocked-app" hidden={locked}>{children}</div>}
  </lockContext.Provider>;
}
