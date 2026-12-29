import {failure} from "./Failure";
import {ask} from "../components/Confirm";
import {outcome} from "../data/club";
import {useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {push} from "./Alerts";
import {Capacitor} from "@capacitor/core";
import {faGamepad} from "@fortawesome/free-solid-svg-icons";
import {club} from "../api";
import {useAuth} from "../auth";
import ProfileLabel from "./ProfileLabel";

export function ShareTest({path,title}){
  const [copy,set]=useState("");
  const native=Capacitor.isNativePlatform();
  const url=(native?import.meta.env.VITE_API_BASE||location.origin:location.origin).replace(/\/$/,"")+path;
  async function share(){
    try{
      if(native)return await push.shareTest({url,title});
      if(navigator.share)return await navigator.share({title,text:title,url});
      await navigator.clipboard.writeText(url);set("Ссылка скопирована");
    }catch(e){if(e.name!=="AbortError")set(url);}
  }
  return <div className="actions share-test"><button type="button" className="soft" onClick={share}>↗ Поделиться</button>
    {!native&&<a href={"calm://open"+path}>В приложении</a>}{copy&&<small role="status">{copy}</small>}</div>;
}
export function RunStats({quiz,answers}){
  const {user}=useAuth();
  const [data,set]=useState(null),[error,fail]=useState("");
  useEffect(()=>{
    if(user===undefined)return;
    let active=true;
    club(user,"run/"+quiz.id,{answers,revision:quiz.revision}).then(d=>{if(active)set(d);}).catch(e=>{if(active)fail(failure(e));});
    return ()=>{active=false;};
  },[user?.id,user===undefined]);
  if(!data)return <small>{error||"Считаем ответы…"}</small>;
  const index=outcome(answers.map((answer,i)=>quiz.questions[i].options[answer].result));
  const same=data.results[index],percent=Math.round(100*same/data.total);
  const tail=same%10;
  const noun=tail>=2&&tail<=4&&(same%100<12||same%100>14)?"человека":"человек";
  return <section className="run-stats" aria-label="Такой же результат" role="status" data-keep-clear>
    <strong>{percent}%</strong><span>{same} {noun}</span>
  </section>;
}
export function FunHistory({user}){
  const [rows,set]=useState([]),[error,fail]=useState("");
  const [loaded,ready]=useState(false);
  async function load(e){
    if(loaded||!e.currentTarget.open)return;
    try{set(await club(user,"runs"));ready(true);fail("");}catch(e){fail(failure(e));}
  }
  async function remove(id){
    if(!await ask("Удалить этот результат из истории?"))return;
    try{await club(user,"runs/"+id,undefined,"DELETE");set(rows.filter(r=>r.id!==id));}catch(e){fail(failure(e));}
  }
  return <details onToggle={load}><ProfileLabel icon={faGamepad}>Для настроения</ProfileLabel>
    {error||(!loaded?"Загружаю…":!rows.length&&"Пока нет результатов.")}
    {rows.map(r=><div key={r.id} className="flow score-row" data-keep-clear><Link to={"/fun/run/"+r.test}>{r.title} ↗</Link>
      {r.image&&<img className="history-art" loading="lazy" src={r.image} alt="Иллюстрация к результату"/>}
      <span className="history-outcome">{/^\d+$/.test(r.test)?r.result:r.result.replace(" \u00b7 ","\n").replace("Твоё место силы \u2014 тропинка без указателей.","Тебе особенно хорошо на тропинке без указателей.")}</span><small>{new Date(r.created).toLocaleDateString("ru")}</small>
      <button className="soft" onClick={()=>remove(r.id)}>Удалить результат</button></div>)}
  </details>;
}
