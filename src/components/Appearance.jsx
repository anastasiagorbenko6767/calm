import {useState} from "react";
import {Capacitor} from "@capacitor/core";
import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faPlus} from "@fortawesome/free-solid-svg-icons";
import {phraseForDay} from "../data/dailyPhrases";
import useLocalDay from "../hooks/useLocalDay";
import {push} from "./Alerts";
import Qualm from "./Qualm";

import ThemeSwitch from "./ThemeSwitch";

export default function Appearance(){
  const day=useLocalDay();
  const [note,show]=useState("");
  const android=Capacitor.getPlatform()==="android";
  async function install(){
    if(android){
      try{
        const {requested}=await push.pinPhrase();
        if(requested){show("Подтверди добавление на главном экране Android.");return;}
      }catch{}
    }
    show("На телефоне с установленным Calm зажми свободное место на рабочем столе. Открой «Виджеты», выбери Calm и перетащи «Фразу дня» на экран.");
  }
  return <section className="appearance" data-keep-clear>
    <ThemeSwitch/>
    <div className="widget-sample"><Qualm face="good" flower still/><span><b>Фраза дня</b>{phraseForDay(day)}</span></div>
    <button type="button" className="widget-add" onClick={install}><Icon icon={faPlus}/> Установить виджет</button>
    {note&&<small role="status">{note}</small>}
  </section>;
}
