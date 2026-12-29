import {failure} from "../components/Failure";
import {ask} from "../components/Confirm";
import {ShareTest,RunStats} from "../components/TestTools";
import {sound} from "../lib/sound";
import {useBack} from "../components/Navigation";
import { useState,useEffect } from "react";
import { Link,useNavigate,useParams } from "react-router-dom";
import { useAuth } from "../auth";
import { club } from "../api";
import { funTests,funRevision } from "../data/fun";
import { validResults,validQuestion,outcome,normalizeQuiz } from "../data/club";
import { Space,Feedback,Avatar } from "../components/ClubUI";
import PhotoPicker from "../components/PhotoPicker";
import Qualm from "../components/Qualm";

function Take({quiz,back,preview=false}) {
  const [answers,setAnswers]=useState([]);
  const i=answers.length;
  const row=quiz.questions[i], winner=!row&&outcome(answers.map((n,i)=>quiz.questions[i].options[n].result));
  useBack(()=>{if(i>0&&row)step(answers.slice(0,-1));else back();return true;});
  function step(next){sound(next.length===quiz.questions.length?"win":"drop");setAnswers(next);window.scrollTo(0,0);}
  if(!row)return <section className="sheet fun-finish" data-keep-clear>
    <div className="finish-head"><button className="soft" onClick={back}>← Вернуться</button><span>{quiz.title}</span></div>
    <ResultCard quiz={quiz} winner={winner}/>
    {!preview&&<RunStats quiz={quiz} answers={answers}/>}
    <button className="action" onClick={()=>step([])}>Ещё раз</button>
    {!preview&&<ShareTest path={"/fun/run/"+quiz.id} title={quiz.title}/>}
  </section>;
  return <section className="sheet flow fun-steps">
    <button className="soft" onClick={back}>← Вернуться</button>
    <h2>{quiz.title}</h2>
    {!preview&&<ShareTest path={"/fun/run/"+quiz.id} title={quiz.title}/>}
    <progress max={quiz.questions.length} value={i}/>
    <div className="flow step" key={i}>
      <small>Вопрос {i+1} из {quiz.questions.length}</small>
      <h3>{row.text}</h3>
      {row.image&&<img className="quiz-art" src={row.image} alt="Иллюстрация к вопросу"/>}
      <div className={row.options.some(o=>o.image)?"picture-grid":"flow"}>
        {row.options.map((_,j)=>{
          const o=row.options[(j+i)%row.options.length];
          return <button className="choice" key={j} onClick={()=>step([...answers,(j+i)%row.options.length])}>
            {o.image&&<img src={o.image} alt={o.text?"":"Вариант "+(j+1)}/>}{o.text}
          </button>;
        })}
      </div>
      {i>0 && <button className="soft" onClick={()=>step(answers.slice(0,-1))}>Предыдущий вопрос</button>}
    </div>
  </section>;
}

const notes={
  forest:[["🦦","Придумай забавное название самому обычному событию дня."],["🐾","Пройди знакомый маршрут и отыщи три детали, которые обычно ускользают."],["🍊","Пригласи кого-нибудь на чай. Даже на десять минут."]],
  palace:[["⛵","Выбери на карте место, где никогда не была твоя компания."],["🌷","Дай вторую жизнь одной забытой вещи."],["💌","Напиши две строки тому, чьи слова ты до сих пор помнишь."]],
  pond:[["🪽","Сегодня попробуй новую дорогу домой."],["🪷","Найди самый тихий уголок рядом и побудь там пару минут."],["✨","Устрой вечер при свете одной гирлянды."]],
  music:[["🎷","Включи незнакомую песню и угадай, какой будет следующая нота."],["🎸","Собери плейлист из трёх песен про сегодняшний день."],["🌊","Запиши десять секунд звуков вокруг. Что слышно на заднем плане?"]],
  weather:[["🍃","Оставь в планах свободные полчаса для спонтанной прогулки."],["☀️","Поймай на фото самый тёплый луч света за день."],["🌙","Подари одной мечте первую строчку в дневнике."],["🌦️","Включи любимую песню и потанцуй до конца припева."]],
  place:[["⚓","Найди точку, откуда видно далеко. Дай глазам немного отдохнуть."],["🌳","Собери свой уголок для чтения из того, что есть под рукой."],["🏡","Найди рядом с домом место, куда хотелось бы пригласить друзей."]],
  magic:[["⏳","Оставь себе пять минут, когда ничего не нужно успевать."],["🔎","Найди смешное лицо в узоре или в облаках."],["🫶","Спроси близкого человека, что его сегодня удивило."]]
};
function ResultCard({quiz,winner}){
  const [flipped,turn]=useState(false);
  const result=quiz.results[winner];
  const note=notes[quiz.id]?.[winner];
  const [title,description]=note?result.text.split("\n"):[result.text||"Вариант "+(winner+1)];
  return <div className="outcome-card">
    <small>Твой результат</small>
    {result.image?<img className="outcome-art" src={result.image} alt="Иллюстрация к результату"/>:
      note?<button className="pond-letter" aria-pressed={flipped} onClick={()=>turn(!flipped)}>
        <span className="letter-turn">
          <span className="letter-front" aria-hidden={flipped}>
            <span className="result-pond"><Qualm face={winner%2?"good":"amazing"} flower/><i aria-hidden="true">{note[0]}</i></span>
            <span>Открыть послание Квалма</span>
          </span>
          <span className="letter-back" aria-hidden={!flipped}><b>Идея на сегодня</b>{note[1]}<small>Вернуть открытку</small></span>
        </span>
      </button>:<Qualm className="outcome-qualm" face="amazing" flower/>}
    {note?<><h2>{title}</h2><p>{description}</p></>:<p className="custom-outcome">{title}</p>}
  </div>;
}

const option=result=>({text:"",result});
const question=()=>({text:"",options:[option(0),option(1)]});
const blank=()=>({title:"",description:"",cover:"",results:[{text:""},{text:""}],questions:[question(),question()]});
const update=(list,index,values)=>list.map((x,i)=>i===index?{...x,...values}:x);
const without=(list,index)=>list.filter((_,i)=>i!==index);
function Creator({user,close,initial}) {
  const [quiz,setQuiz]=useState(initial||blank);
  const [preview,setPreview]=useState(false);
  const [tab,setTab]=useState(0);
  const [n,setN]=useState(0);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const {results,questions}=quiz;
  const row=questions[n];
  function patch(changes){setQuiz(q=>({...q,...(typeof changes==="function"?changes(q):changes)}));setMessage("");}
  function changeRow(changes){patch(q=>({questions:update(q.questions,n,typeof changes==="function"?changes(q.questions[n]):changes)}));}
  function changeOption(i,changes){changeRow(r=>({options:update(r.options,i,changes)}));}
  function move(t,index=n){setTab(t);setN(index);window.scrollTo(0,0);}
  async function removeResult(index){
    if(!await ask("Убрать результат? Ответы, которые вели к нему, перейдут к первому результату."))return;
    patch({results:without(results,index),questions:questions.map(r=>({...r,options:r.options.map(o=>({...o,result:o.result===index?0:o.result>index?o.result-1:o.result}))}))});
  }
  async function finish(publish){
    if(!quiz.title.trim()){move(0);setMessage("Дай тесту название.");return;}
    if(!validResults(results)){
      move(1);setMessage("У каждого результата должна быть своя картинка или уникальный текст.");return;
    }
    const bad=questions.findIndex(r=>!validQuestion(r,results.length));
    if(bad!==-1){
      move(2,bad);setMessage("Добавь вопрос и разные варианты ответа. Вместо подписи можно выбрать картинку.");return;
    }
    const used=new Set(questions.flatMap(r=>r.options.map(o=>o.result)));
    const unused=results.findIndex((_,i)=>!used.has(i));
    if(unused!==-1){move(2);setMessage("Ни один ответ не ведёт к результату №"+(unused+1)+". Назначь его в списке под вариантом ответа.");return;}
    if(!publish){setPreview(true);window.scrollTo(0,0);return;}
    if(new Blob([JSON.stringify(quiz)]).size>12*1024*1024){setMessage("Тест больше 12 МБ. Удали несколько изображений.");return;}
    if(!await ask("Тест и ссылка на страницу автора станут доступны всем. Опубликовать?"))return;
    setBusy(true);
    try {await club(user,"tests",initial?{...quiz,editId:initial.id}:quiz);close(true);}
    catch(e){setMessage(failure(e));setBusy(false);}
  }
  useBack(()=>{if(preview)return false;ask("Закрыть конструктор без сохранения?").then(ok=>{if(ok)close(false);});return true;});
  if(preview)return <Take preview quiz={quiz} back={()=>setPreview(false)}/>;
  return <section className="sheet flow builder">
    <h2>{initial?"Редактировать тест":"Новый тест"}</h2>
    <div className="chips">{["Обложка","Итоги "+results.length,"Вопросы "+questions.length].map((t,i)=>
      <button key={i} aria-pressed={tab===i} onClick={()=>move(i)}>{t}</button>)}</div>
    {message && <p role="alert">{message}</p>}
    {tab===0?<div key="cover" className="flow step">
      <label>Название<input value={quiz.title} maxLength={80} placeholder="Какой ты цветок?" onChange={e=>patch({title:e.target.value})}/></label>
      <label>Описание<textarea rows="3" maxLength={500} value={quiz.description} placeholder="Что узнают участники?" onChange={e=>patch({description:e.target.value})}/></label>
      <PhotoPicker label="Обложка теста" value={quiz.cover} onChange={cover=>patch({cover})}/>
      <small>Тест смогут пройти все. Если карточка в знакомствах скрыта, автор будет указан под номером. Не добавляй личные данные. Размер теста с картинками до 12 МБ.</small>
    </div>:tab===1?<div key="results" className="flow step">
      <p>Придумай хотя бы два итога. Для каждого можно выбрать картинку, добавить текст или оставить только фото.</p>
      {results.map((r,i)=><div className="flow build-row" key={i}>
        <label>Результат №{i+1}<textarea rows="2" maxLength={400} value={r.text} onChange={e=>patch({results:update(results,i,{text:e.target.value})})}/></label>
        <div className="actions">
          <PhotoPicker value={r.image} onChange={image=>patch(q=>({results:update(q.results,i,{image})}))}/>
          {results.length>2&&<button className="soft" onClick={()=>removeResult(i)}>Убрать итог</button>}
        </div>
      </div>)}
      <button className="soft" onClick={()=>patch({results:[...results,{text:""}]})}>+ Результат</button>
    </div>:<div className="flow step" key={"question"+n}>
      <div className="pager">
        <button className="soft" disabled={!n} onClick={()=>move(2,n-1)}>←</button>
        <select aria-label="Номер вопроса" value={n} onChange={e=>move(2,Number(e.target.value))}>
          {questions.map((r,i)=><option key={i} value={i}>Вопрос {i+1} {r.text.slice(0,30)||"Новый"}</option>)}
        </select>
        <button className="soft" disabled={n===questions.length-1} onClick={()=>move(2,n+1)}>→</button>
      </div>
      <label>Вопрос {n+1} из {questions.length}<textarea rows="2" value={row.text} maxLength={240} placeholder="На какой картинке тебе уютнее?" onChange={e=>changeRow({text:e.target.value})}/></label>
      <PhotoPicker label="Иллюстрация" value={row.image} onChange={image=>changeRow({image})}/>
      <small>Каждый ответ даёт один балл выбранному итогу. При равенстве решает последний ответ в пользу одного из лидеров.</small>
      {row.options.map((o,i)=><div className="flow build-row" key={i}>
        <input aria-label={"Ответ "+(i+1)} value={o.text} maxLength={160} placeholder={"Вариант "+(i+1)+" текст или фото"} onChange={e=>changeOption(i,{text:e.target.value})}/>
        <div className="actions">
          <PhotoPicker value={o.image} onChange={image=>changeOption(i,{image})}/>
          {row.options.length>2&&<button className="soft" onClick={()=>changeRow({options:without(row.options,i)})}>Убрать ответ</button>}
        </div>
        <select aria-label={"Итог ответа "+(i+1)} value={o.result} onChange={e=>changeOption(i,{result:Number(e.target.value)})}>
          {results.map((r,k)=><option key={k} value={k}>→ Итог {k+1} {r.text.slice(0,32)}</option>)}
        </select>
      </div>)}
      <button className="soft" onClick={()=>changeRow({options:[...row.options,option(row.options.length%results.length)]})}>+ Вариант ответа</button>
      <div className="actions">
        {n+1<questions.length&&<button className="action" onClick={()=>move(2,n+1)}>Следующий →</button>}
        <button className="soft" onClick={()=>{patch({questions:[...questions,question()]});move(2,questions.length);}}>+ Вопрос</button>
        {questions.length>2&&<button className="soft" onClick={async()=>{if(await ask("Убрать этот вопрос?")){patch({questions:without(questions,n)});move(2,Math.max(0,n-1));}}}>Убрать вопрос</button>}
      </div>
    </div>}
    <div className="actions">
      {tab<2?<button className="action" onClick={()=>move(tab+1)}>Дальше →</button>:<>
        <button className="soft" disabled={busy} onClick={()=>finish(false)}>Проверить</button>
        <button className="action" disabled={busy} onClick={()=>finish(true)}>Опубликовать</button>
      </>}
      <button className="soft" disabled={busy} onClick={async()=>{if(await ask("Выйти без сохранения?"))close(false);}}>Отмена</button>
    </div>
  </section>;
}

export default function Fun(){
  const {authorId}=useParams();
  return <Catalog key={authorId||"all"} authorId={authorId}/>;
}
function Catalog({authorId}){
  const {user}=useAuth();
  const [items,setItems]=useState([]);
  const [author,setAuthor]=useState(null);
  const [tab,setTab]=useState(authorId?1:0);
  const [next,setNext]=useState(null);
  const [create,setCreate]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function load(before) {
    setBusy(true);
    try {
      const data=await club(user,"tests?owner="+(Number(authorId)||0)+(before?"&before="+before:""));
      if(authorId)setAuthor(await club(user,"authors/"+Number(authorId)));
      setItems(prev=>before?[...prev,...data.items]:data.items);
      setNext(data.next);setError("");
    } catch(e){setError(failure(e));}
    finally{setBusy(false);}
  }
  useEffect(()=>{load();},[user?.id]);
  async function remove(id) {
    if(!await ask("Удалить этот тест у всех пользователей?"))return;
    try{await club(user,"tests/"+id,undefined,"DELETE");setItems(items.filter(t=>t.id!==id));if(author)setAuthor({...author,total:author.total-1});}
    catch(e){setError(failure(e));}
  }
  return <Space title={authorId?"Профиль автора":"Тесты для настроения"} subtitle={!create&&!authorId&&"В конце узнаешь, у скольких участников такой же результат."}>
    {create?<Creator user={user} initial={create===true?null:create} close={published=>{
      setCreate(false);window.scrollTo(0,0);
      if(published){setTab(1);setNotice("Тест опубликован! В профиле доступна рамка «Сирень».");load();}
    }}/>:<>
      {authorId?<><Link className="back-home" to="/fun">← Ко всем тестам</Link>
        {author&&<article className="sheet my-card">
          {author.face&&<div className={"portrait-cover cover-"+author.cover}><Avatar profile={author}/></div>}
          <h2>{author.nickname}</h2><p>{author.bio}</p><small>Публикаций {author.total}</small>{user&&<Link className="action" to={"/feed/author/"+author.id}>Профиль автора</Link>}</article>}</>:
        <><div className="actions">{user?<button className="action" onClick={()=>{setCreate(true);setNotice("");}}>+ Создать тест</button>:<Link to="/login">Войти и создать тест</Link>}<Link to="/tests">Психологические тесты</Link></div>
        <div className="chips"><button aria-pressed={!tab} onClick={()=>setTab(0)}>От Квалма</button><button aria-pressed={!!tab} onClick={()=>setTab(1)}>От участников</button></div></>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!tab?<div className="play-catalog">{funTests.map((t,i)=><section className="sheet fun-card" key={t.id}>
        <Qualm face={["amazing","good","okay","meh"][i%4]} flower={i%2===1}/>
        <div><h2>{t.title}</h2><small>{t.questions.length} вопр. {t.inspiration && <>Идея <a target="_blank" rel="noreferrer" href={t.inspiration[1]}>{t.inspiration[0]}</a></>}</small></div>
        <Link className="action" to={"/fun/run/"+t.id}>Играть</Link>
      </section>)}</div>:<>
        {!items.length && !busy && !error && <p>Здесь появится первый опубликованный тест.</p>}
        {items.map(t=><section key={t.id} className="sheet flow">
          <div className="person">{t.cover?<img className="test-cover" src={t.cover} alt=""/>:<Qualm className="fun-frog" face="good"/>}
            <div><h3>{t.title}</h3><Link to={"/fun/"+t.owner}>{t.author}</Link> {t.length} вопр.</div></div>
          <p>{t.description}</p>
          <div className="actions">
            <Link className="action" to={"/fun/run/"+t.id}>Пройти</Link>
            {t.mine&&<button className="soft" onClick={async()=>{try{setCreate(await club(user,"tests/"+t.id));window.scrollTo(0,0);}catch(e){setError(failure(e));}}}>Редактировать</button>}
            {(t.mine||user?.admin)&&<button className="soft" onClick={()=>remove(t.id)}>Удалить</button>}
          </div>
          <Feedback subject={"Тест №"+t.id}/>
        </section>)}
        {(next||error) && <button className="soft" disabled={busy} onClick={()=>load(next)}>Загрузить ещё</button>}
      </>}
    </>}
  </Space>;
}
export function RunQuiz(){
  const {testId}=useParams(),{user}=useAuth();
  const [q,set]=useState(null),[error,fail]=useState("");
  const go=useNavigate();
  useEffect(()=>{
    let active=true;
    const local=funTests.find(t=>t.id===testId);
    if(local)set({...normalizeQuiz(local),revision:funRevision});
    else club(user,"tests/"+testId).then(r=>{if(active)set(r);}).catch(e=>{if(active)fail(failure(e));});
    return ()=>{active=false;};
  },[testId]);
  return <Space title="Тест для настроения">{q?<Take key={testId} quiz={q} back={()=>history.state?.idx?go(-1):go("/fun",{replace:true})}/>:<p>{error||"Открываем…"}</p>}</Space>;
}
