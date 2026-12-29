// Hue in degrees, saturation and brightness in the range [0, 1].
export function fromHex(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(pair=>parseInt(pair,16)/255);
  const v=Math.max(r,g,b),delta=v-Math.min(r,g,b);
  const sector=!delta?0:v===r?(g-b)/delta:v===g?(b-r)/delta+2:(r-g)/delta+4;
  return {h:(sector*60+360)%360,s:v?delta/v:0,v};
}

export function toHex({h,s,v}){
  function channel(offset){
    const k=(offset+h/60)%6;
    const value=v*(1-s*Math.max(0,Math.min(k,4-k,1)));
    return Math.round(255*value).toString(16).padStart(2,"0");
  }
  return "#"+[5,3,1].map(channel).join("");
}
