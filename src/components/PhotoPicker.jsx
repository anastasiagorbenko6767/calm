import AvatarCrop from "./AvatarCrop";
import { useRef, useState } from "react";

async function resize(file, square, maxSide) {
  if (!file.type.startsWith("image/") || file.size>12000000) throw Error();
  const img = await createImageBitmap(file);
  const canvas=document.createElement("canvas");
  const side=Math.min(img.width,img.height);
  const w=square?side:img.width, h=square?side:img.height;
  const scale=square?144/side:Math.min(1,maxSide/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*scale));
  canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#eef7e5";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,(img.width-w)/2,(img.height-h)/2,w,h,0,0,canvas.width,canvas.height);
  img.close();
  for(const quality of [.8,.65,.49,.3]){
    const data=canvas.toDataURL("image/jpeg",quality);
    if(data.length<=(square?30000:200000))return data;
  }
  throw Error();
}

export default function PhotoPicker({value,onChange,label="Картинка",square=false,maxSide=560,onBusy}) {
  const input=useRef(null);
  const [crop,edit]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  async function pick(e){
    const file=e.target.files[0];
    e.target.value="";
    if(!file)return;
    if(square){
      setError(false);
      if(!file.type.startsWith("image/")||file.size>12000000){setError(true);return;}
      edit(file);return;
    }
    setBusy(true);onBusy?.(true);setError(false);
    try{
      const data=await resize(file,square,maxSide);
      if(input.current)onChange(data);
    }catch{setError(true);}
    finally{setBusy(false);onBusy?.(false);}
  }
  return <div className="photo-pick">
    <input hidden ref={input} type="file" accept="image/*" onChange={pick}/>
    {value&&!square&&<img src={value} alt={label}/>}
    <button className="soft" type="button" disabled={busy} onClick={()=>{window.calmPicking=Date.now()+2500;input.current.click();}}>{busy?"Загрузка…":value?"Заменить фото":"+ "+label}</button>
    {value&&square&&<button type="button" className="soft" onClick={()=>edit(value)}>Изменить фото</button>}
    {crop&&<AvatarCrop source={crop} onClose={()=>edit(null)} apply={image=>{onChange(image);edit(null);}}/>}
    {value&&<button className="soft" type="button" aria-label="Убрать фото" onClick={()=>onChange("")}>×</button>}
    {error&&<small role="alert">Выбери другое фото в формате JPEG или PNG до 12 МБ.</small>}
  </div>;
}
