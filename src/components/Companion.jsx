import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Qualm from "./Qualm";
import {sound} from "../lib/sound";
import {faces} from "../data/club";

const obstacles = "header, #root :is(button,a,summary,input,textarea,select,label,[data-keep-clear],[role=button],.portrait,.note-preview,.paper,.member-card,.book-toolbar,.stats-strip,h1,h2,h3,h4,p,small,.quiz-art,.journal-editor-heading,.journal-chat-bubble,.forum-body,.chips,.test-cover)";
const clamp = (n,low,high) => Math.max(low,Math.min(n,high));
function bounds(r) {
  const edge=r+3;
  const left=edge, right=document.documentElement.clientWidth-edge;
  const top=document.querySelector("header").getBoundingClientRect().bottom+edge;
  const bottom=window.innerHeight-edge-6;
  return {left,right,top,bottom};
}

function landing(target,r) {
  const {left,right,top,bottom}=bounds(r);
  const rects=[...document.querySelectorAll(obstacles)].map(el=>el.getBoundingClientRect())
    .filter(b=>b.width && b.bottom>=0 && b.top<=innerHeight);
  const blocked=(x,y)=>rects.some(b=>x>b.left-r-2 && x<b.right+r+2 && y>b.top-r-2 && y<b.bottom+r+2);
  const aim={x:clamp(target.x,left,right),y:clamp(target.y,top,bottom)};
  if(!blocked(aim.x,aim.y))return aim;
  let best=null, distance=Infinity;
  for(let y=top;y<=bottom;y+=12)for(let x=left;x<=right;x+=12){
    const score=(aim.x-x)**2+(aim.y-y)**2;
    if(score<distance && !blocked(x,y)){best={x,y};distance=score;}
  }
  return best;
}

export default function Companion(){
  const ref=useRef(null);
  const [mood,change]=useState(0);
  useLayoutEffect(()=>{
    const pet=ref.current;
    const reduce=matchMedia("(prefers-reduced-motion: reduce)");
    let timer,flight,point,drag,frame,settle;
    function schedule(){
      clearTimeout(timer);
      if(!reduce.matches && !document.hidden && !drag && !pet.matches(":focus-visible")){
        timer=setTimeout(()=>move({x:Math.random()*innerWidth,y:Math.random()*innerHeight}),9000);
      }
    }
    function place(p){
      point=p;
      const r=pet.offsetWidth/2;
      pet.style.transform="translate3d("+(p.x-r)+"px,"+(p.y-r)+"px,0)";
    }
    function move(target,animate=true){
      if(drag)return;
      const r=pet.offsetWidth/2;
      const next=landing(target,r);
      if(next&&point&&!pet.classList.contains("no-space")&&Math.hypot(next.x-point.x,next.y-point.y)<2&&!drag&&flight?.playState==="running")return;
      const old=pet.getBoundingClientRect();
      const dest=next||{x:innerWidth-r-4,y:bounds(r).top};
      const shouldJump=point && Math.hypot(old.left+r-dest.x,old.top+r-dest.y)>4 && animate && !reduce.matches && pet.animate;
      flight?.cancel();
      pet.style.pointerEvents=next?"auto":"none";
      pet.classList.toggle("no-space",!next);
      place(dest);
      if(shouldJump){
        const x=dest.x-r, y=dest.y-r;
        const arc=Math.min(48,Math.hypot(x-old.left,y-old.top)*.18);
        flight=pet.animate([
          {transform:"translate("+old.left+"px,"+old.top+"px)"},
          {transform:"translate("+(x+old.left)/2+"px,"+((y+old.top)/2-arc)+"px) rotate(8deg)"},
          {transform:pet.style.transform}
        ],{duration:Math.min(1150,480+Math.hypot(old.left-x,old.top-y)*.68),easing:"cubic-bezier(.25,.68,.31,1)"});
      }
      schedule();
    }
    function reflow(){
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      settle=setTimeout(()=>{frame=requestAnimationFrame(()=>move(point||{x:innerWidth*.85,y:innerHeight*.54},true));},145);
    }
    function down(e){
      if(!e.isPrimary || e.button!==0)return;
      clearTimeout(timer);
      const b=pet.getBoundingClientRect();
      flight?.cancel();
      place({x:b.left+b.width/2,y:b.top+b.height/2});
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:point};
      pet.setPointerCapture(e.pointerId);
      pet.classList.add("held");
      sound("frog");
      change(i=>(i+1)%faces.length);
    }
    function pointer(e){
      if(drag?.id!==e.pointerId)return;
      const {left,right,top,bottom}=bounds(pet.offsetWidth/2);
      place({x:clamp(drag.start.x+e.clientX-drag.x,left,right),y:clamp(drag.start.y+e.clientY-drag.y,top,bottom)});
    }
    function end(e){
      if(drag?.id!==e.pointerId)return;
      if(e.type==="pointerup")pointer(e);
      drag=null;
      pet.classList.remove("held");
      move(point);
    }
    function call(e){
      if(e.target.closest("main") && !e.target.closest(obstacles) && !window.getSelection()?.toString()){
        change(i=>(i+1)%faces.length);
        move({x:e.clientX,y:e.clientY});
      }
    }
    const observer=new ResizeObserver(reflow);
    const page=document.querySelector("#root");
    observer.observe(page);
    const changes=new MutationObserver(reflow);
    changes.observe(document.querySelector("#root"),{childList:true,subtree:true});
    move({x:innerWidth*.85,y:innerHeight*.54});
    const listeners=[[window,"scroll",reflow],[window,"resize",reflow],[document,"visibilitychange",reflow],
      [document,"click",call],[reduce,"change",reflow],[pet,"pointerdown",down],[pet,"pointermove",pointer],
      [pet,"pointerup",end],[pet,"pointercancel",end],[pet,"lostpointercapture",end],[pet,"focus",schedule],[pet,"blur",schedule]];
    listeners.forEach(([target,name,fn])=>target.addEventListener(name,fn));
    return ()=>{
      listeners.forEach(([target,name,fn])=>target.removeEventListener(name,fn));
      clearTimeout(settle);changes.disconnect();observer.disconnect();cancelAnimationFrame(frame);clearTimeout(timer);flight?.cancel();
    };
  },[]);
  return createPortal(<button type="button" ref={ref} className="companion"
    onClick={e=>{if(e.detail===0){sound("frog");change(i=>(i+1)%faces.length);}}} aria-label="Сменить настроение Мини-Квалма">
    <Qualm face={faces[mood]} flower/>
  </button>,document.body);
}