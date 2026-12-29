import {useSyncExternalStore} from "react";
import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faMoon,faSun} from "@fortawesome/free-solid-svg-icons";

const key="calm:theme";
const listeners=new Set();
function subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
const isNight=()=>document.documentElement.dataset.theme==="night";
function apply(night){
  document.documentElement.dataset.theme=night?"night":"day";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content",night?"#0c211f":"#205744");
  listeners.forEach(fn=>fn());
}
try{apply(localStorage.getItem(key)==="night");}catch{apply(false);}
window.addEventListener("storage",e=>{if(e.key===key||e.key===null)apply(e.newValue==="night");});

export default function ThemeSwitch({compact=false}){
  const night=useSyncExternalStore(subscribe,isNight);
  function toggle(){
    apply(!night);
    try{localStorage.setItem(key,night?"day":"night");}catch{}
  }
  const action=night?"Включить дневную тему":"Включить ночную тему";
  if(compact)return <button type="button" className="theme-quick" aria-label={action} title={action} onClick={toggle}>
    <Icon key={action} icon={night?faSun:faMoon}/>
  </button>;
  return <button className="night-toggle" type="button" role="switch" aria-checked={night} onClick={toggle}>
    <Icon icon={night?faMoon:faSun}/><b>Ночная тема</b><i/>
  </button>;
}
