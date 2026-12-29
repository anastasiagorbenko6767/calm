import {useEffect,useRef} from "react";
import {useNavigate,useLocation} from "react-router-dom";
import {useAppLocked} from "./AppGate";

import {dismissQuestion} from "./Confirm";

const handlers=[];
export function useBack(callback){
  const ref=useRef(callback);
  ref.current=callback;
  useEffect(()=>{
    handlers.push(ref);
    return ()=>handlers.splice(handlers.indexOf(ref),1);
  },[]);
}
export function back(){
  if(document.querySelector(".calm-confirm[open]")){dismissQuestion();return true;}
  const layer=Array.from(document.querySelectorAll("dialog[open]")).pop();
  const curtain=(layer||document).querySelector(".reaction-curtain");
  if(curtain){curtain.click();return true;}
  if(layer){
    if(layer.dispatchEvent(new Event("cancel",{cancelable:true})))layer.close();
    return true;
  }
  for(const ref of [...handlers].reverse())if(ref.current())return true;
  return false;
}
export default function Navigation(){
  const {pathname}=useLocation(),navigate=useNavigate(),locked=useAppLocked();
  useEffect(()=>dismissQuestion,[pathname,locked]);
  function go(){
    if(locked)return true;
    if(back())return true;
    if(pathname==="/")return false;
    if(window.history.state?.idx>0)navigate(-1);else navigate("/",{replace:true});
    return true;
  }
  useEffect(()=>{
    window.calmBack=go;
    const link=e=>{
      const path=e.detail;
      if(/^\/(journal|messages|notifications|tests\/[\w-]+|fun\/run\/[\w-]+)(\?book=1)?$/.test(path))navigate(path);
    };
    window.addEventListener("calm-link",link);
    return ()=>{delete window.calmBack;window.removeEventListener("calm-link",link);};
  });
  return pathname!=="/"?<button type="button" className="return-btn" aria-label="Назад" onClick={go}>‹</button>:null;
}
