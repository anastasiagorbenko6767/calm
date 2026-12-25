import { useState,useEffect } from "react";
import { Link } from "react-router-dom";
import { club } from "../api";
import { useAuth } from "../auth";
import { Space } from "../components/ClubUI";
import Qualm from "../components/Qualm";
import Breathing from "../components/Breathing";

const senses=[
  "Найди глазами пять предметов. Заметь их цвета и очертания.",
  "Отметь четыре ощущения от прикосновения. Например, ткань рукава или пол под ногами.",
  "Прислушайся к трём звукам рядом или вдали.",
  "Заметь два запаха или вспомни два любимых аромата.",
  "Заметь один вкус. Можно сделать глоток воды или представить любимый фрукт."
];
function Senses(){
  const [i,set]=useState(0);
  return <section className="sheet flow senses">
    <strong>{i===5?"✓":5-i}</strong>
    <h2 className="step" key={i}>{senses[i] || "Готово. Что сейчас замечаешь вокруг?"}</h2>
    <div className="actions">
      {i>0&&<button className="soft" onClick={()=>set(i-1)}>Назад</button>}
      <button className="action" onClick={()=>set((i+1)%6)}>{i===5?"Ещё раз":"Дальше"}</button>
    </div>
  </section>;
}

const pads=["good","amazing","okay","meh"];
function Chorus(){
  const {user}=useAuth();
  const [sequence,setSequence]=useState([]);
  const [level,setLevel]=useState(2);
  const [moves,setMoves]=useState([]);
  const [flash,setFlash]=useState(null);
  const [phase,setPhase]=useState("start");
  const [message,setMessage]=useState("");
  useEffect(()=>{
    if(phase!=="watch")return;
    const timers=[];
    for(let i=0;i<level;i++){
      timers.push(setTimeout(()=>setFlash(sequence[i]),450+i*850));
      timers.push(setTimeout(()=>setFlash(null),1030+i*850));
    }
    timers.push(setTimeout(()=>setPhase("turn"),350+level*850));
    return ()=>timers.forEach(clearTimeout);
  },[phase,sequence,level]);
  function replay(){setMoves([]);setFlash(null);setPhase("watch");}
  async function start(){
    setMessage("");setPhase("loading");
    try{
      const data=user?await club(user,"game",{}):Array.from({length:6},()=>Math.floor(Math.random()*4));
      setSequence(data);setLevel(2);replay();
    }catch(e){setMessage(e.message);setPhase("start");}
  }
  async function choose(index){
    if(phase!=="turn")return;
    if(index!==sequence[moves.length]){setPhase("retry");return;}
    const next=[...moves,index];
    setMoves(next);
    if(next.length<level)return;
    if(level<sequence.length){setLevel(level+1);replay();return;}
    if(user){
      setPhase("loading");
      try {await club(user,"win",{sequence:next});setMessage("Тебе доступна корона в украшениях профиля!");}
      catch(e){setMessage("Не удалось сохранить награду. "+e.message);}
    }
    setPhase("won");
  }
  const status={start:"Запомни, в каком порядке загораются кувшинки, и повтори. Всего пять раундов, время не ограничено.",watch:"Запомни подсвеченные номера",turn:"Теперь нажимай в том же порядке",retry:"Попробуем этот раунд ещё раз?",won:"Ты собрал весь хор!",loading:"Секунду…"};
  return <section className="sheet flow">
    <h2>Хор пруда</h2>
    <small>Раунд {level-1} из 5 · за победу открывается корона</small>
    <p aria-live="polite">{status[phase]} {flash!==null?" · "+(flash+1):""}</p>
    <div className="lilies">{pads.map((face,i)=>
      <button key={face} className={flash===i?"lit":""} disabled={phase!=="turn"} onClick={()=>choose(i)}>
        <Qualm face={flash===i?"amazing":face} still={flash!==i}/><b>{i+1}</b>
      </button>)}</div>
    {phase==="turn" && <div className="tune">{sequence.slice(0,level).map((_,i)=><span key={i}>{moves[i]===undefined?"·":moves[i]+1}</span>)}</div>}
    {["start","won"].includes(phase)&&<button className="action" onClick={start}>{phase==="won"?"Сыграть ещё":"Начать"}</button>}
    {["turn","retry"].includes(phase)&&<button className="soft" onClick={replay}>Показать ещё раз</button>}
    {message && <p role="status">{message}</p>}
    {user?phase==="won"&&<Link to="/profile">Мои украшения →</Link>:<Link to="/login">Войди перед игрой, чтобы получить награду</Link>}
  </section>;
}

export default function Play(){
  const [mode,setMode]=useState("");
  const [breath,setBreath]=useState(false);
  return <Space title="Поляна Квалма" subtitle={mode?"":"Выбери, что хочется сделать сейчас."}>
    {!mode ? <div className="meadow">
      {[
        ["breath","Подышать вместе","1 минута","Следуй за кругом. Вдохни, пока он растёт, и выдохни, когда он уменьшается.","good"],
        ["senses","Вернуться в момент","5 шагов","Замечай предметы, звуки и ощущения вокруг по подсказкам Квалма.","okay"],
        ["game","Хор пруда","5 раундов","Смотри, какие кувшинки загораются. Потом нажми на них в том же порядке.","amazing"]
      ].map(([key,title,time,desc,face])=><button className="sheet" key={key} onClick={()=>key==="breath"?setBreath(true):setMode(key)}>
        <Qualm face={face}/><span><small>{time}</small><strong>{title}</strong>{desc}</span><b>→</b>
      </button>)}
    </div>:<>
      <button className="soft" onClick={()=>setMode("")}>← Выбрать занятие</button>
      {mode==="game"?<Chorus/>:<Senses/>}
    </>}
    {breath && <Breathing onDismiss={()=>setBreath(false)}/>}
  </Space>;
}
