import {FontAwesomeIcon as Icon} from "@fortawesome/react-fontawesome";
import {faMicrophone,faPause,faPlay,faStop,faXmark,faSpinner} from "@fortawesome/free-solid-svg-icons";
import {useEffect,useRef,useState} from "react";
import {club} from "../api";
export function Voice({onReady,disabled}){
  const recorder=useRef(null),stopper=useRef(null);
  const mounted=useRef(true),cancelled=useRef(false);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const [pending,wait]=useState(false),[elapsed,seconds]=useState(0);
  const [active,setActive]=useState(false),[error,setError]=useState("");
  useEffect(()=>()=>{clearTimeout(stopper.current);const r=recorder.current;if(r){r.onstop=null;r.stream.getTracks().forEach(t=>t.stop());}},[]);
  useEffect(()=>{
    if(!active)return;
    const start=Date.now();
    const timer=setInterval(()=>seconds(Math.floor((Date.now()-start)/1000)),500);
    const hide=()=>{if(document.hidden&&recorder.current?.state==="recording")recorder.current.stop();};
    document.addEventListener("visibilitychange",hide);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",hide);};
  },[active]);
  async function record(){
    setError("");
    if(active){if(recorder.current.state==="recording")recorder.current.stop();return;}
    if(pending)return;
    cancelled.current=false;wait(true);seconds(0);
    let stream;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return;}
      const chunks=[],r=new MediaRecorder(stream,{audioBitsPerSecond:64000});
      recorder.current=r;
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      r.onstop=()=>{
        clearTimeout(stopper.current);stream.getTracks().forEach(t=>t.stop());setActive(false);
        if(cancelled.current)return;
        const blob=new Blob(chunks,{type:r.mimeType.split(";")[0]});
        if(!blob.size||blob.size>3200000){setError("Пустая или слишком длинная запись.");return;}
        const reader=new FileReader();reader.onload=()=>{if(mounted.current)onReady(reader.result);};reader.readAsDataURL(blob);
      };
      r.start();setActive(true);stopper.current=setTimeout(()=>{if(r.state==="recording")r.stop();},120000);
    }catch{stream?.getTracks().forEach(t=>t.stop());setError("Разреши доступ к микрофону для записи.");}finally{if(mounted.current)wait(false);}
  }
  return <>{active?<span className="record-controls">
    <button type="button" aria-label="Отменить запись" onClick={()=>{cancelled.current=true;record();}}><Icon icon={faXmark}/></button>
    <button type="button" className="voice-btn" aria-pressed="true" onClick={record} aria-label="Закончить запись"><Icon icon={faStop}/> {stamp(elapsed)}</button>
  </span>:<button type="button" className="voice-btn" disabled={pending||disabled} onClick={record} aria-label="Записать голосовое">
    <Icon spin={pending} icon={pending?faSpinner:faMicrophone}/>
  </button>}
  {error&&<small role="alert">{error}</small>}</>;
}
const stamp=s=>Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");
const idle=Array.from({length:34},(_,i)=>.24+Math.abs(Math.sin(i*3.4)*Math.cos(i*1.12))*.64);
let current;
async function decode(src){
  const bytes=Uint8Array.from(atob(src.split(",")[1]),v=>v.charCodeAt(0));
  const ctx=new window.OfflineAudioContext(1,1,16000);
  const buffer=await ctx.decodeAudioData(bytes.buffer);
  const data=buffer.getChannelData(0),part=Math.max(1,Math.floor(data.length/idle.length));
  const peaks=idle.map((_,n)=>{
    let peak=0;
    for(let i=part*n;i<Math.min(data.length,(n+1)*part);i+=3)peak=Math.max(peak,Math.abs(data[i]));
    return peak;
  });
  const max=Math.max(.001,...peaks);
  return {duration:buffer.duration,bars:peaks.map(v=>.12+v/max*.88)};
}

export function AudioMessage({source,user,path}){
  const ref=useRef(),alive=useRef(true);
  const [meta,setMeta]=useState({duration:0,bars:idle}),[playing,show]=useState(false),[busy,wait]=useState(false);
  const [time,tick]=useState(0),[speed,rate]=useState(1),[error,fail]=useState("");
  useEffect(()=>{
    alive.current=true;
    const audio=ref.current;
    const stop=()=>{if(document.hidden)audio.pause();};
    document.addEventListener("visibilitychange",stop);
    if(source)load(source);
    return ()=>{alive.current=false;audio.pause();if(current===audio)current=null;document.removeEventListener("visibilitychange",stop);};
  },[source,path]);
  function load(src){
    ref.current.src=src;
    decode(src).then(m=>{if(alive.current)setMeta(m);}).catch(()=>{});
  }
  async function toggle(){
    const a=ref.current;
    if(!a.paused){a.pause();return;}
    wait(true);fail("");
    try{
      if(!a.src){
        const {audio}=await club(user,path);
        if(!alive.current)return;
        load(audio);
      }
      if(current&&current!==a)current.pause();
      current=a;a.playbackRate=speed;
      await a.play();
    }catch{if(alive.current)fail("Не удалось воспроизвести. Нажми ещё раз.");}
    finally{if(alive.current)wait(false);}
  }
  const total=meta.duration;
  return <div className="audio-pill" data-keep-clear>
    <audio ref={ref} hidden preload="metadata" onLoadedMetadata={e=>{
      const duration=e.currentTarget.duration;
      if(Number.isFinite(duration))setMeta(m=>({...m,duration}));
    }} onTimeUpdate={e=>tick(e.currentTarget.currentTime)} onPlay={()=>show(true)} onPause={()=>show(false)} onEnded={()=>{show(false);tick(0);}}/>
    <button className="play-voice" type="button" disabled={busy} aria-label={playing?"Пауза":"Слушать голосовое"} onClick={toggle}>
      <Icon icon={busy?faSpinner:playing?faPause:faPlay} spin={busy}/>
    </button>
    <div className="wave-column">
      <div className="peaks">{meta.bars.map((n,i)=><i key={i} style={{height:Math.round(n*100)+"%",opacity:time>0&&i/meta.bars.length<time/total?1:.4}}/>)}
        <input aria-label="Позиция записи" type="range" min="0" max={total||1} disabled={!total} step=".05" value={Math.min(time,total)} onChange={e=>{const t=+e.target.value;ref.current.currentTime=t;tick(t);}}/>
      </div>
      <span>{error||(total?stamp(playing||time>0?time:Math.ceil(total)):time?stamp(time):"Голосовое")}</span>
    </div>
    <button type="button" className="audio-rate" aria-label="Изменить скорость" onClick={()=>{const s=speed===2?1:speed+.5;rate(s);ref.current.playbackRate=s;}}>{speed}×</button>
  </div>;
}
