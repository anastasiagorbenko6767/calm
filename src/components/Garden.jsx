import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Link,useLocation} from "react-router-dom";
import {flowers} from "../data/community";
import {club} from "../api";
import {ask} from "./Confirm";
import {failure} from "./Failure";
import FeedLayer from "./FeedLayer";

const when=(time,clock=false)=>new Date(time).toLocaleString("ru-RU",{
  day:"numeric",month:"short",...(clock?{hour:"2-digit",minute:"2-digit"}:{})
});
const styles=Object.keys(flowers);
function GiftEditor({busy,submit}){
  const [picked,pick]=useState(styles[0]),[wish,write]=useState("");
  const ref=useRef(null);
  return <form className="garden-compose" onSubmit={e=>{e.preventDefault();submit({flower:picked,wish:wish.trim()});}}>
    <div className="petals" role="group" aria-label="Выбери цветок">
      {styles.map(f=><button type="button" key={f} aria-label={"Выбрать "+f} aria-pressed={picked===f} onClick={()=>pick(f)}>{f}</button>)}
    </div>
    <label>Твоё пожелание
      <textarea ref={ref} rows="4" maxLength={300} value={wish} placeholder="Напиши пару тёплых строк…" onChange={e=>write(e.target.value)}/>
    </label>
    <div className="wish-presets" aria-label="Готовые пожелания">
      {Object.values(flowers).map(text=><button key={text} type="button" className="soft" onClick={()=>{write(text);ref.current.focus();}}>{text}</button>)}
    </div>
    <small>Пожелание увидят гости профиля, когда откроют подарок. Дарить этому человеку можно раз в 24 часа.</small>
    <div className="gift-actions"><small>{wish.length} / 300</small>
      <button type="submit" className="action" disabled={busy||!wish.trim()}>Подарить {picked}</button>
    </div>
  </form>;
}

export default function Garden({user,host}){
  const [data,set]=useState(null),[busy,wait]=useState(false),[error,fail]=useState("");
  const [opened,open]=useState(null),[availableAt,until]=useState(0),[gift,display]=useState(null);
  const own=host===user.id,path="garden/"+host;
  const location=useLocation(),panel=useRef(null);
  const fromAlert=own&&new URLSearchParams(location.search).has("garden");
  function receive(result,append=false){
    until(result.retryMs>0?Date.now()+result.retryMs:0);
    set(prev=>append&&prev?{...result,items:[...prev.items,...result.items]}:result);
  }
  useEffect(()=>{
    let active=true;
    open(null);set(null);fail("");wait(false);
    club(user,path).then(result=>{
      if(!active)return;
      receive(result);
      if(fromAlert){
        panel.current.open=true;
        requestAnimationFrame(()=>panel.current?.scrollIntoView({block:"center"}));
      }
    }).catch(e=>{if(active)fail(failure(e));});
    return ()=>{active=false;};
  },[host,user.id,fromAlert,location.key]);
  useEffect(()=>{
    if(!availableAt)return;
    const t=setTimeout(()=>until(0),Math.max(0,availableAt-Date.now())+100);
    return ()=>clearTimeout(t);
  },[availableAt]);
  useEffect(()=>{
    if(!Number.isInteger(opened))return;
    let active=true;
    club(user,path+"/gifts/"+opened).then(row=>{if(active)display(row);})
      .catch(e=>{if(active)fail(failure(e));});
    return ()=>{active=false;};
  },[opened,host,user.id]);
  function select(id){
    if(busy)return;
    display(null);fail("");open(id);
  }
  async function more(){
    wait(true);fail("");
    try{receive(await club(user,path+"?before="+data.items.at(-1).id),true);}
    catch(e){fail(failure(e));}finally{wait(false);}
  }
  async function submit(payload){
    if(busy||payload.giftId&&!await ask("Убрать это пожелание из сада?"))return;
    wait(true);fail("");
    try{
      await club(user,path,payload);
      open(null);
      if(payload.giftId)set(prev=>({...prev,items:prev.items.filter(r=>r.id!==payload.giftId)}));
      else until(Date.now()+86400000);
      if(!payload.giftId||data.items.length===1)receive(await club(user,path));
    }catch(e){
      if(e.status===429){
        open(null);
        try{receive(await club(user,path));}catch{}
      }
      fail(failure(e));
    }finally{wait(false);}
  }
  return <details className="guest-garden" ref={panel} data-keep-clear>
    <summary><b>Сад гостей</b> <span>{data?.items.slice(0,3).map(x=>x.flower).join("")||(own?"🌱":"Оставить цветок")}</span></summary>
    {error&&!opened&&<p role="alert">{error}</p>}
    {data&&!own&&(availableAt?<p className="garden-next">Следующий подарок можно отправить {when(availableAt,true)}</p>:
      <button type="button" className="action send-flower" disabled={busy} onClick={()=>select("new")}>Подарить цветок</button>)}
    {data&&!data.items.length&&<p>{own?"Здесь будут цветы с пожеланиями от гостей твоего открытого профиля.":"Здесь пока нет подарков."}</p>}
    {!!data?.items.length&&<div className="garden-grid">
      {data.items.map(r=><button key={r.id} type="button" className={"gift-tile bloom-"+styles.indexOf(r.flower)}
        aria-label={"Открыть подарок от "+r.name+", "+when(r.created,true)} onClick={()=>select(r.id)}>
        <span aria-hidden="true">{r.flower}</span><b>{r.name}</b><small>{when(r.created)}</small>
      </button>)}
    </div>}
    {data?.more&&<button type="button" className="soft garden-more" disabled={busy} onClick={more}>Показать ещё</button>}
    {opened&&createPortal(<FeedLayer variant="garden-dialog" title={opened==="new"?"Цветок с пожеланием":"Подарок в саду"} onClose={()=>select(null)}>
      {opened==="new"?<GiftEditor busy={busy} submit={submit}/>:gift?<section className="unwrapped">
        <span className={"gift-bloom bloom-"+styles.indexOf(gift.flower)}>{gift.flower}</span>
        <Link to={gift.visitor===user.id?"/profile":"/feed/author/"+gift.visitor}>{gift.name}</Link>
        <small>{when(gift.created,true)}</small>
        <p>{gift.wish}</p>
        {(own||gift.visitor===user.id)&&<button type="button" className="soft" disabled={busy} onClick={()=>submit({giftId:gift.id})}>Убрать из сада</button>}
      </section>:!error&&<p className="garden-wait">Открываем подарок…</p>}
      {error&&<p className="garden-wait" role="alert">{error}</p>}
    </FeedLayer>,document.body)}
  </details>;
}
