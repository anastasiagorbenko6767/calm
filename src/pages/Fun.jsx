import { useState,useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { club } from "../api";
import { funTests } from "../data/fun";
import { validQuiz,outcome } from "../data/club";
import { Space,Feedback } from "../components/ClubUI";
import Qualm from "../components/Qualm";

function Take({quiz,back}) {
  const [answers,setAnswers]=useState([]);
  const i=answers.length;
  const row=quiz.questions[i];
  return <section className="sheet flow">
    <button className="soft" onClick={back}>← Вернуться</button>
    <h2>{quiz.title}</h2>
    <progress max={quiz.questions.length} value={i}/>
    {row?<div className="flow step" key={i}>
      <small>Вопрос {i+1} из {quiz.questions.length}</small>
      <h3>{row[0]}</h3>
      {row.slice(1).map((_,j)=>{
        const k=(j+i)%quiz.results.length;
        return <button className="choice" key={k} onClick={()=>setAnswers([...answers,k])}>{row[k+1]}</button>;
      })}
      {i>0 && <button className="soft" onClick={()=>setAnswers(answers.slice(0,-1))}>Предыдущий вопрос</button>}
    </div>:<div className="flow step" role="status">
      <Qualm className="fun-frog" face="amazing"/>
      <h3>{quiz.results[outcome(answers)]}</h3>
      <button className="action" onClick={()=>setAnswers([])}>Ещё раз</button>
    </div>}
  </section>;
}
const blank = ()=>({title:"",results:["",""],questions:[["","",""],["","",""]]});
function Creator({user,close}) {
  const [quiz,setQuiz]=useState(blank);
  const [preview,setPreview]=useState(false);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const {results,questions}=quiz;
  function patch(changes){setQuiz({...quiz,...changes});setMessage("");}
  function resize(add){
    if (!add && !confirm("Убрать последний результат и его варианты ответов?"))return;
    const change=arr=>add?[...arr,""]:arr.slice(0,-1);
    patch({results:change(results),questions:questions.map(change)});
  }
  async function publish(e){
    e.preventDefault();
    if(!validQuiz(quiz)||busy)return;
    if(!confirm("Тест станет доступен всем. Опубликовать?"))return;
    setBusy(true);
    try {await club(user,"tests",quiz);close(true);}
    catch(e){setMessage(e.message);setBusy(false);}
  }
  if(preview)return <Take quiz={quiz} back={()=>setPreview(false)}/>;
  return <form className="sheet flow" onSubmit={publish}>
    <h2>Конструктор теста</h2>
    <p>Придумай от 2 до 4 результатов. У каждого вопроса ответ №1 приносит балл результату №1 и так далее. При равенстве решает последний ответ в пользу одного из лидеров.</p>
    <label>Название<input value={quiz.title} required maxLength={80} onChange={e=>patch({title:e.target.value})}/></label>
    {results.map((r,i)=><label key={i}>Результат №{i+1}
      <textarea rows="2" maxLength={220} value={r} required onChange={e=>patch({results:results.map((v,k)=>k===i?e.target.value:v)})}/>
    </label>)}
    <div className="actions">
      {results.length<4 && <button className="soft" type="button" onClick={()=>resize(true)}>+ Результат</button>}
      {results.length>2 && <button className="soft" type="button" onClick={()=>resize(false)}>Убрать последний</button>}
    </div>
    {questions.map((row,i)=><fieldset key={i} className="flow question-edit">
      <legend>Вопрос {i+1}</legend>
      {row.map((v,j)=><input key={j} value={v} maxLength={120} required aria-label={j?"К результату "+j:"Вопрос "+(i+1)}
        placeholder={j?"Ответ для результата №"+j:"Текст вопроса"} onChange={e=>patch({questions:questions.map((a,k)=>i!==k?a:a.map((x,l)=>j===l?e.target.value:x))})}/>)}
      {questions.length>2 && <button className="soft" type="button" onClick={()=>patch({questions:questions.filter((_,k)=>k!==i)})}>Убрать вопрос</button>}
    </fieldset>)}
    {questions.length<10 && <button className="soft" type="button" onClick={()=>patch({questions:[...questions,Array(results.length+1).fill("")]})}>+ Вопрос</button>}
    <small>Тест будет публичным. Не добавляй личные данные. Укажи разные результаты и разные ответы в каждом вопросе.</small>
    {message && <p role="alert">{message}</p>}
    <div className="actions">
      <button className="soft" disabled={!validQuiz(quiz)||busy} type="button" onClick={()=>{setPreview(true);window.scrollTo(0,0);}}>Проверить</button>
      <button className="action" disabled={!validQuiz(quiz)||busy}>Опубликовать</button>
      <button className="soft" disabled={busy} type="button" onClick={()=>{if(confirm("Выйти без сохранения?"))close(false);}}>Отмена</button>
    </div>
  </form>;
}

export default function Fun(){
  const {user}=useAuth();
  const [items,setItems]=useState([]);
  const [next,setNext]=useState(null);
  const [quiz,setQuiz]=useState(null);
  const [create,setCreate]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function load(before) {
    setBusy(true);
    try {
      const data=await club(user,"tests"+(before?"?before="+before:""));
      setItems(prev=>before?[...prev,...data.items]:data.items);
      setNext(data.next);setError("");
    } catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  useEffect(()=>{load();},[user?.id]);
  async function remove(id) {
    if(!confirm("Удалить этот тест у всех пользователей?"))return;
    try{await club(user,"tests/"+id,undefined,"DELETE");setItems(items.filter(t=>t.id!==id));}
    catch(e){setError(e.message);}
  }
  function show(q){setQuiz(q);window.scrollTo(0,0);}
  return <Space title="Тесты для настроения" subtitle="Играем из любопытства. Ответы остаются на этом экране и не попадают в историю профиля.">
    {create?<Creator user={user} close={published=>{
      setCreate(false);window.scrollTo(0,0);
      if(published){setNotice("Тест опубликован! В профиле доступна рамка «Сирень».");load();}
    }}/>:quiz?<Take quiz={quiz} back={()=>show(null)}/>:<>
      <div className="actions">{user?<button className="action" onClick={()=>{setCreate(true);setNotice("");}}>+ Создать тест</button>:<Link to="/login">Войти и создать тест</Link>}<Link to="/tests">Психологические тесты</Link></div>
      {notice && <p role="status">{notice}</p>}
      {funTests.map(t=><section className="sheet fun-card" key={t.id}>
        <Qualm face={t.id==="pond"?"amazing":"good"} flower={t.id==="palace"}/>
        <div><h2>{t.title}</h2>
          {t.inspiration && <small>Идея формата · <a target="_blank" rel="noreferrer" href={t.inspiration[1]}>{t.inspiration[0]}</a></small>}</div>
        <button className="action" onClick={()=>show(t)}>Играть</button>
      </section>)}
      <h2>От участников</h2>
      {error && <p role="alert">{error}</p>}
      {!items.length && !busy && !error && <p>Здесь появится первый опубликованный тест.</p>}
      {items.map(t=><section key={t.id} className="sheet flow">
        <h3>{t.title}</h3>
        <div className="actions">
          <button className="action" onClick={()=>show(t)}>Пройти</button>
          {(t.mine||user?.admin)&&<button className="soft" onClick={()=>remove(t.id)}>Удалить</button>}
        </div>
        <Feedback subject={"Тест №"+t.id}/>
      </section>)}
      {(next||error) && <button className="soft" disabled={busy} onClick={()=>load(next)}>Загрузить ещё</button>}
    </>}
  </Space>;
}
