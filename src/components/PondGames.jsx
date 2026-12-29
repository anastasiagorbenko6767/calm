import {failure} from "./Failure";
import {awardGoals,progressFor,choirLevels,lightLevels} from "../data/community";
import {Space} from "./ClubUI";
import {useEffect,useState,useRef} from "react";
import {Link} from "react-router-dom";
import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faTrophy,faLeaf,faLightbulb,faStar} from "@fortawesome/free-solid-svg-icons";
import {club} from "../api";
import {useAuth} from "../auth";
import {moods} from "../data/moods";
import {board,flip,all,litAt,lightSize} from "../lib/pondGames";
import {sound} from "../lib/sound";
import Qualm from "./Qualm";


const icons=["🌙","🍀","🌸","🍒","🪷","☀️","🍄","🦋","🦆","🌈","🐞"];
function clue(initial,moves){
  const remaining=new Set(initial.answer);
  for(const i of moves){if(remaining.has(i))remaining.delete(i);else remaining.add(i);}
  return remaining.values().next().value;
}

export function Levels({level,select,mode,busy,refresh}){
  const {user}=useAuth();
  const [scores,set]=useState([]);
  useEffect(()=>{
    let active=true;
    if(user)club(user,"levels").then(list=>{if(active)set(list.filter(r=>r.mode===mode));}).catch(()=>{});
    return ()=>{active=false;};
  },[user?.id,mode,refresh]);
  const count=mode==="game"?choirLevels:mode==="lights"?lightLevels:15;
  const difficulty=level<6?"Лёгкий":level<11?"Средний":level<16?"Сложный":
    mode==="lights"?(level<=20?"Эксперт":level<=25?"Мастер":"Легенда"):level<=20?"Ансамбль":"Оркестр";
  const score=scores.find(r=>r.level===level);
  return <div className="game-levels">
    <strong>Уровень {level} {difficulty}</strong>
    <div>{Array.from({length:count},(_,i)=><button key={i} disabled={busy} aria-pressed={i+1===level} onClick={()=>select(i+1)}>{i+1}{scores.some(s=>s.level===i+1)?" ✓":""}</button>)}</div>
    {score&&<small>✓ Пройдено {mode!=="game"&&"Лучший результат "+score.best+" ход."}</small>}
  </div>;
}

export function Achievements(){
  const {user}=useAuth();
  return <Space title="Достижения" privatePage>{user&&<Awards user={user}/>}</Space>;
}
function Awards({user}){
  const [data,setData]=useState(null),[error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    club(user,"profile").then(p=>{if(active)setData(p);}).catch(e=>{if(active)setError(failure(e));});
    return ()=>{active=false;};
  },[user.id]);
  const goals=awardGoals;
  return <section className="sheet award-shelf">
    {data&&<div className="award-total"><Icon icon={faTrophy}/> {goals.filter(([id])=>data.unlocked.includes(id)).length} из {goals.length} наград. Пройдено уровней {data.levels?.length||0} из {15+lightLevels+choirLevels}</div>}
    {error&&<p role="alert">{error}</p>}
    {data&&<div className="badges">
      {goals.map(([key,title,goal,mode,target])=>{
        const won=data.unlocked.includes(key),r=data.records?.find(g=>g.mode===mode);
        return <div key={key} className={won?"earned":""}>
          <Icon icon={won?faStar:faLeaf}/><span><b>{title}</b><small>{won?"Открыто ":""}{goal}</small>
          {target&&<progress value={progressFor(data.levels||[],mode)} max={target}/>}
          {r&&!target&&<small>Побед {r.wins}, лучший счёт {r.best} ход.</small>}</span>
        </div>;
      })}
      <small>Награды можно надеть в разделе «Изменить профиль» → «Фото и оформление».</small>
      <Link to="/play" className="action">На поляну</Link>
    </div>}
  </section>;
}

export default function PondGame({mode}){
  const {user}=useAuth();
  const [level,setLevel]=useState(1);
  const pairs=mode==="pairs";
  const [preview,count]=useState(0),grid=useRef();
  const seconds=n=>n<=5?6:n<=10?5:4;
  useEffect(()=>{
    if(!preview)return;
    const timer=setTimeout(()=>count(n=>Math.max(0,n-1)),1000);
    return ()=>clearTimeout(timer);
  },[preview]);
  const [initial,setInitial]=useState(null),[moves,setMoves]=useState([]);
  const [found,setFound]=useState([]),[peek,setPeek]=useState([]);
  const [hint,setHint]=useState(null),[status,setStatus]=useState(""),[busy,setBusy]=useState(false);
  const size=initial?.size||3;
  const mask=pairs?0:moves.reduce((m,i)=>flip(m,i,size),initial?.mask||0);
  const lit=mask?.toString(2).replaceAll("0","").length;
  const won=pairs?found.length===initial?.length:mask===all(size);
  const path="pond/"+mode;
  useEffect(()=>{
    if(peek.length!==2)return;
    const t=setTimeout(()=>setPeek([]),1120-level*45);
    return ()=>clearTimeout(t);
  },[peek]);
  function select(n){count(0);setLevel(n);setInitial(null);setMoves([]);setFound([]);setPeek([]);setStatus("");}
  async function start(n=level){
    select(n);
    setBusy(true);setStatus("");
    try{
      const data=user?await club(user,path,{level:n}):board(mode,undefined,n);
      if(pairs)count(seconds(n));
      setInitial(data);setFound([]);setMoves([]);setPeek([]);setHint(null);
    }catch(e){setStatus(failure(e));}
    finally{setBusy(false);}
  }
  useEffect(()=>{
    if(initial)grid.current?.scrollIntoView({block:"center",behavior:"instant"});
  },[initial]);
  async function finish(steps){
    sound("win");
    if(!user)return;
    setBusy(true);
    try{
      const r=await club(user,path+"/finish",{moves:steps});
      setStatus((r.wins===1?"Открыто украшение «"+(pairs?"Лотос":"Светлячок")+"»! ":"")+"Побед "+r.wins+", лучший счёт "+r.best+" ход.");
    }catch(e){setStatus(failure(e));}
    finally{setBusy(false);}
  }
  function choose(i){
    if(won||busy||preview||peek.length===2||peek.includes(i)||found.includes(i))return;
    const next=[...moves,i];
    setMoves(next);setHint(null);
    if(!pairs){
      if(flip(mask,i,size)===all(size))finish(next);
      else sound("drop");
    }else if(!peek.length||initial[peek[0]]!==initial[i]){
      setPeek([...peek,i]);sound("drop");
    }else{
      const matched=[...found,peek[0],i];
      setFound(matched);setPeek([]);
      if(matched.length===initial.length)finish(next);
      else sound("bell");
    }
  }
  return <section className="sheet flow pond-game" data-keep-clear>
    <h2>{pairs?"Двойники Квалма":"Светлячки"}</h2>
    <p>{pairs?"Переворачивай по две карточки. Одинаковые эмоции останутся открытыми. Найди все пары, чтобы получить лотос.":"Зажги все огоньки. Нажатие переключает выбранный огонёк и его соседей сверху, снизу и по бокам."}</p>
    {!pairs&&initial?<button className="soft board-back" disabled={busy} onClick={()=>select(level)}>‹ Уровень {level}. Сменить</button>:<Levels level={level} select={select} mode={mode} busy={busy} refresh={status}/>}
    <small>{pairs?(level+2)+(level<=2?" пары":" пар")+", время на запоминание "+seconds(level)+" с":lightSize(level)+" × "+lightSize(level)+", цель по ходам "+(initial?.answer?.length??level+1)}</small>
    {initial!==null&&<>
      {preview>0?<b role="status" className="memory-count">Запомни карточки {preview} с</b>:<b aria-live="polite">{pairs?"Пары "+found.length/2+" / "+initial.length/2:"Горят "+lit+" / "+size*size} Ходов {pairs?Math.floor(moves.length/2):moves.length}</b>}
      {pairs?<div ref={grid} className="find-pairs" style={{gridTemplateColumns:"repeat("+(level<3?3:level<7?4:level<11?5:6)+",1fr)"}}>{initial.map((n,i)=>{
        const open=preview>0||found.includes(i)||peek.includes(i);
        return <button key={i} className={found.includes(i)?"matched":open?"turned":""}
          disabled={won||open||peek.length===2} aria-label={"Карточка "+(i+1)+(open?" "+(moods[n]?.label||icons[n-6]):"")} onClick={()=>choose(i)}>
          {open?(moods[n]?<Qualm still face={moods[n].face}/>:icons[n-6]):<Icon icon={faLeaf}/>}
        </button>;
      })}</div>:<div ref={grid} className={"glow-board"+(size>5?" glow-large":"")} style={{gridTemplateColumns:"repeat("+size+",minmax(0,1fr))"}}>{Array.from({length:size*size},(_,i)=>
        <button key={i} disabled={won} aria-label={"Огонёк "+(i+1)} aria-pressed={litAt(mask,i)}
          className={hint===i?"suggest":""} onClick={()=>choose(i)}><Icon icon={faLightbulb}/></button>)}</div>}
      {!pairs&&!won&&<div className="actions">
        <button className="soft" onClick={()=>setHint(clue(initial,moves))}>Подсказка</button>
        <button className="soft" disabled={!moves.length} onClick={()=>{setMoves(moves.slice(0,-1));setHint(null);}}>Отменить ход</button>
      </div>}
      {won&&<div className="celebrate" role="status"><Qualm face="amazing" flower/><b>{pairs?"Все пары нашлись!":"Поляна сияет!"}</b></div>}
    </>}
    {status&&<p role="status">{status}</p>}
    <div className="actions">
      <button className="action" disabled={busy||user===undefined} onClick={()=>start()}>{initial===null?"Начать":won?"Ещё партия":"Начать заново"}</button>
      {won&&level<(pairs?15:lightLevels)&&<button className="soft" disabled={busy} onClick={()=>start(level+1)}>Следующий уровень →</button>}
      {won&&user&&<span>Награды в меню ☰</span>}
      {user===null&&<Link to="/login">Войди до начала игры, чтобы получать награды</Link>}
    </div>
  </section>;
}
