import {failure} from "./Failure";
import {useEffect,useState} from "react";
import {useNavigate} from "react-router-dom";
import {Capacitor,registerPlugin} from "@capacitor/core";
import {faBell} from "@fortawesome/free-solid-svg-icons";
import {club} from "../api";
import {audible,audioPreference,sound} from "../lib/sound";
import ProfileLabel from "./ProfileLabel";

const native=Capacitor.getPlatform()==="android";
export const push=registerPlugin("CalmPush");
const endpoint=(import.meta.env.VITE_API_BASE||"").replace(/\/$/,"")+"/api/club/push-check";

export async function restoreAlerts(user){
  if(!native)return;
  const {allowed,owner}=await push.status();
  if(owner)await push.stop();
  if(!allowed)return;
  const {token}=await club(user,"push-ticket",{});
  await push.start({owner:String(user.id),url:endpoint,token});
}

export function useAlerts(user){
  const navigate=useNavigate();
  useEffect(()=>{
    if(!native||user===undefined)return;
    let active=true;
    async function check(){
      if(document.hidden)return;
      try{
        const {owner}=await push.status();
        if(!active)return;
        if(owner&&owner!==String(user?.id))await push.stop();
        const {path}=await push.takeTap();
        if(active&&path&&/^\/(journal|notifications|tests\/[\w-]+|fun\/run\/[\w-]+)?(\?book=1)?$/.test(path))navigate(path);
      }catch{}
    }
    check();
    window.addEventListener('calm-intent',check);
    document.addEventListener("visibilitychange",check);
    return ()=>{active=false;window.removeEventListener("calm-intent",check);document.removeEventListener("visibilitychange",check);};
  },[user?.id,user===undefined]);
}

export default function Alerts({user}){
  const [audio,setAudio]=useState(audible);
  const [allowed,allow]=useState(true),[delivery,mode]=useState("");
  const [on,setOn]=useState(false),[grace,setGrace]=useState(()=>localStorage.getItem("calm:grace")==="yes");
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[open,setOpen]=useState(false);
  useEffect(()=>{
    if(!native||!open||busy)return;
    let active=true,timer;
    const update=()=>push.status().then(result=>{
      if(!active)return;
      clearTimeout(timer);
      mode(result.delivery);
      if(result.delivery==="pending")timer=setTimeout(update,1200);
      allow(result.allowed);setOn(result.allowed&&result.owner===String(user.id));
      if(result.allowed&&result.owner===String(user.id))setError("");
    }).catch(()=>setError("Установи обновлённый APK для уведомлений."));
    update();
    window.addEventListener("focus",update);
    document.addEventListener("visibilitychange",update);
    return ()=>{active=false;clearTimeout(timer);window.removeEventListener("focus",update);document.removeEventListener("visibilitychange",update);};
  },[user.id,open,busy]);
  async function toggle(){
    setBusy(true);setError("");
    try{
      if(on){
        await push.stop();setOn(false);
        await club(user,"push-ticket",undefined,"DELETE");
      }else{
        const {token}=await club(user,"push-ticket",{});
        await push.start({owner:String(user.id),url:endpoint,token});
        setOn(true);
      }
    }catch(e){setError(failure(e));}
    finally{setBusy(false);}
  }
  return <details onToggle={e=>setOpen(e.currentTarget.open)}>
    <ProfileLabel icon={faBell}>Звуки и уведомления</ProfileLabel>
    <div className="alert-settings flow">
      <label className="opt"><input type="checkbox" checked={audio} onChange={()=>setAudio(audioPreference(!audio))}/> Звуки в приложении</label>
      <small>Кваканье Мини-Квалма, лайки, игры и новые события. Настройка общая для этого устройства.</small>
      {audio&&<div className="actions"><button className="soft" onClick={()=>sound("frog")}>Ква-ква</button><button className="soft" onClick={()=>sound("bell")}>Уведомление</button></div>}
      {native?<><label className="opt"><input type="checkbox" checked={on} disabled={busy} onChange={toggle}/> Включить уведомления</label>
        {!allowed&&<button className="soft" type="button" onClick={()=>push.settings().catch(e=>setError(failure(e)))}>Разрешить в настройках Android ↗</button>}
        <small role="status">{!on?"Сообщения, ответы, знакомства и реакции.":delivery==="ready"?"Быстрые уведомления подключены.":delivery==="pending"?"Подключаем быстрые уведомления…":"Работает периодическая проверка. Уведомления могут задерживаться."}</small>
      </>:<small>Фоновые уведомления можно включить в приложении для Android.</small>}
      <label className="opt"><input type="checkbox" checked={grace} onChange={()=>{localStorage.setItem("calm:grace",grace?"no":"yes");setGrace(!grace);}}/> Не спрашивать PIN в течение минуты после сворачивания</label>
      {error&&<span role="alert">{error}</span>}
    </div>
  </details>;
}