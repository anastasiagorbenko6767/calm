import {choirSize,choirLevels} from "../data/community";
import {failure} from "../components/Failure";
import {useBack} from "../components/Navigation";
import { useState,useEffect,useRef } from "react";
import { Link } from "react-router-dom";
import { club } from "../api";
import { useAuth } from "../auth";
import { Space } from "../components/ClubUI";
import Qualm from "../components/Qualm";
import PondGame,{Levels} from "../components/PondGames";
import {sound} from "../lib/sound";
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

const pads=["good","amazing","okay","meh","bad","awful","amazing","good","okay"];
function Chorus(){
  const {user}=useAuth();
  const [difficulty,setDifficulty]=useState(1);
  const stage=useRef(null);
  const voices=choirSize(difficulty);
  const speed=difficulty<=15?1020-34*difficulty:680-(difficulty-16)*16;
  const [sequence,setSequence]=useState([]);
  const [level,setLevel]=useState(2);
  const [moves,setMoves]=useState([]);
  const [flash,setFlash]=useState(null);
  const [phase,setPhase]=useState("start");
  const [message,setMessage]=useState("");
  useEffect(()=>{
    if(phase!=="watch")return;
    stage.current?.scrollIntoView({block:"center",behavior:"instant"});
    const timers=[];
    for(let i=0;i<level;i++){
      timers.push(setTimeout(()=>{setFlash(sequence[i]);sound("choir",sequence[i]);},450+i*speed));
      timers.push(setTimeout(()=>setFlash(null),450+speed*.67+i*speed));
    }
    timers.push(setTimeout(()=>setPhase("turn"),350+level*speed));
    return ()=>timers.forEach(clearTimeout);
  },[phase,sequence,level]);
  function replay(){setMoves([]);setFlash(null);setPhase("watch");}
  function select(n){setDifficulty(n);setMessage("");setLevel(2);setFlash(null);setPhase("start");}
  async function start(n=difficulty){
    select(n);
    setMessage("");setPhase("loading");
    try{
      const data=user?await club(user,"game",{level:n}):Array.from({length:n+3},()=>Math.floor(Math.random()*choirSize(n)));
      setSequence(data);setLevel(2);replay();
    }catch(e){setMessage(failure(e));setPhase("start");}
  }
  async function choose(index){
    if(phase!=="turn")return;
    if(index!==sequence[moves.length]){setPhase("retry");return;}
    sound("choir",index);
    const next=[...moves,index];
    setMoves(next);
    if(next.length<level)return;
    if(level<sequence.length){setLevel(level+1);replay();return;}
    if(user){
      setPhase("loading");
      try {await club(user,"win",{sequence:next});setMessage("Тебе доступна корона в украшениях профиля!");}
      catch(e){setMessage(failure(e));}
    }
    sound("win");setPhase("won");
  }
  const status={start:"Запомни, в каком порядке загораются кувшинки, и повтори. С каждым раундом мелодия длиннее на одну ноту.",watch:"Запомни подсвеченные номера",turn:"Теперь нажимай в том же порядке",retry:"Попробуем этот раунд ещё раз?",won:"Ты собрал весь хор!",loading:"Секунду…"};
  return <section className="sheet flow">
    <h2>Хор пруда</h2>
    {["watch","turn","retry"].includes(phase)?<button type="button" className="soft" onClick={()=>select(difficulty)}>← Выбор уровня</button>:<Levels mode="game" level={difficulty} select={select} busy={phase==="loading"} refresh={phase==="won"}/>}
    <small>Раунд {level-1} из {difficulty+2}. В хоре {voices} голосов</small>
    <p aria-live="polite">{status[phase]} {flash!==null?" "+(flash+1):""}</p>
    <div ref={stage} data-keep-clear className={"lilies choir-"+voices}>{pads.slice(0,voices).map((face,i)=>
      <button key={i} aria-label={"Квалм "+(i+1)} className={flash===i?"lit":""} disabled={phase!=="turn"} onClick={()=>choose(i)}>
        <Qualm flower={i>=6} face={flash===i?"amazing":face} still={flash!==i}/><b>{i+1}</b>
      </button>)}</div>
    {phase==="turn" && <div className="tune">{sequence.slice(0,level).map((_,i)=><span key={i}>{moves[i]===undefined?"":moves[i]+1}</span>)}</div>}
    {["start","won"].includes(phase)&&<button className="action" onClick={()=>start()}>{phase==="won"?"Сыграть ещё":"Начать"}</button>}
    {phase==="won"&&difficulty<choirLevels&&<button className="action" onClick={()=>start(difficulty+1)}>Следующий уровень →</button>}
    {["turn","retry"].includes(phase)&&<button className="soft" onClick={replay}>Показать ещё раз</button>}
    {message && <p role="status">{message}</p>}
    {user?phase==="won"&&<span>Награды в меню ☰</span>:<Link to="/login">Войди перед игрой, чтобы получить награду</Link>}
  </section>;
}

export default function Play(){
  const [mode,setMode]=useState(location.search==="?senses=1"?"senses":"");
  const [breath,setBreath]=useState(false);
  useBack(()=>{if(breath){setBreath(false);return true;}if(mode){setMode("");return true;}return false;});
  return <Space title="Поляна Квалма" subtitle={mode?"":"Выбери, что хочется сделать сейчас."}>
    {!mode ? <div className="meadow">
      {[
        ["breath","Подышать вместе","1 минута","Следуй за кругом. Вдохни, пока он растёт, и выдохни, когда он уменьшается.","good"],
        ["senses","Вернуться в момент","5 шагов","Замечай предметы, звуки и ощущения вокруг по подсказкам Квалма.","okay"],
        ["pairs","Двойники Квалма","15 уровней, до 17 пар","Запоминай эмоции за листочками. Собери все пары и открой лотос.","amazing"],
        ["lights","Светлячки","30 уровней, до 64 огоньков","Зажги всю поляну. Подсказки помогут, если запутаешься.","good"],
        ["game","Хор пруда","25 уровней, до 9 Квалмов","Смотри, какие кувшинки загораются. Потом нажми на них в том же порядке.","amazing"]
      ].map(([key,title,time,desc,face])=><button className="sheet" key={key} onClick={()=>key==="breath"?setBreath(true):setMode(key)}>
        <Qualm face={face}/><span><small>{time}</small><strong>{title}</strong>{desc}</span><b>→</b>
      </button>)}
    </div>:<>
      <button className="soft" onClick={()=>setMode("")}>← Выбрать занятие</button>
      {mode==="game"?<Chorus/>:mode==="senses"?<Senses/>:<PondGame mode={mode}/>}
    </>}
    {breath && <Breathing onDismiss={()=>setBreath(false)}/>}
  </Space>;
}