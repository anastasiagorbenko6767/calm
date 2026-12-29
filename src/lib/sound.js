const samples=new Map();
function playSample(name){
  if(!samples.has(name))samples.set(name,new Audio("/sounds/"+name+".wav"));
  const clip=samples.get(name);
  clip.volume=.68;clip.currentTime=0;clip.play().catch(()=>{});
}
const key="calm:audio:v1";
let ctx;
export function audible(){
  try{return localStorage.getItem(key)==="on";}catch{return false;}
}
export function audioPreference(on){
  try{localStorage.setItem(key,on?"on":"off");}catch{return false;}
  if(on)sound("frog");
  return audible();
}
export function sound(kind,index=0){
  if(!audible()||document.hidden)return;
  if(kind==="frog"||kind==="bell")return playSample(kind==="frog"?"croak":"chime");
  if(!window.AudioContext)return;
  try{
    ctx??=new AudioContext();
    if(ctx.state==="suspended")ctx.resume().catch(()=>{});
    const frog=kind==="frog";
    const notes=kind==="choir"?[[262,294,330,349,392,440,494,523,587][index]]:{frog:[176,146],bell:[659,988],win:[523,659,784,1047],drop:[610]}[kind];
    notes.forEach((f,i)=>{
      const start=ctx.currentTime+i*(frog ? 0.18:.105),end=start+(frog ? 0.17:.32);
      const osc=ctx.createOscillator(),gain=ctx.createGain(),filter=ctx.createBiquadFilter();
      osc.type=frog?"sawtooth":"sine";
      osc.frequency.setValueAtTime(f,start);
      osc.frequency.exponentialRampToValueAtTime(f*(frog?1.42:kind==="drop"?1.5:1),start+.05);
      osc.frequency.exponentialRampToValueAtTime(f*(frog ? 0.71:1),end);
      filter.type=frog?"bandpass":"lowpass";
      filter.frequency.setValueAtTime(frog?510:3200,start);
      if(frog)filter.frequency.exponentialRampToValueAtTime(1100,start+.09);
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(frog ? 0.13:.055,start+.02);
      gain.gain.exponentialRampToValueAtTime(.0001,end);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(start);osc.stop(end);
    });
  }catch{ /* Audio may be disabled on this device. */ }
}
