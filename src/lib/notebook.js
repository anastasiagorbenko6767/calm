// Old pages used percentages for pictures and normalized points for ink.
// Anchor to the measured page height once so typing below a drawing never moves it.
export function singleSheet(pages,heights) {
  if(pages.length===1&&pages[0].space==="px")return pages[0];
  const rows=[],tracks=[],ink=[],parts=[];
  let offset=0;
  pages.forEach((p,i)=>{
    const height=heights[i],px=p.space==="px";
    const place=r=>({...r,y:offset+(px?r.y:r.y*height/100)});
    parts.push(pages.length===1?p.html:"<div>"+(p.html||"<br>")+"</div>");
    rows.push(...p.rows.map(place));
    tracks.push(...(p.tracks||[]).map(place));
    if(p.audio)tracks.push({src:p.audio,x:50,y:offset+height-36});
    for(const stroke of p.ink){
      const points=stroke.points.trim().split(/ +/).map(pair=>{
        const [x,y]=pair.split(",");
        return x+","+Math.round(offset+(px?Number(y):y*height/10000));
      }).join(" ");
      ink.push({...stroke,points});
    }
    offset+=height;
  });
  return {html:parts.join(""),space:"px",rows,tracks,ink,inkBottom:ink.length?offset:0};
}
export function emptySheet(){
  return {html:"",space:"px",rows:[],tracks:[],ink:[]};
}
