// Shared by the UI and the server that checks completed rounds.
export const lightSize=level=>3+Math.floor((level-1)/5);
export function board(mode,random=n=>Math.floor(Math.random()*n),level=0){
  if(mode==="pairs"){
    const n=level?level+2:6;
    const deck=Array.from({length:2*n},(_,i)=>i%n);
    for(let i=deck.length-1;i>0;i--){
      const j=random(i+1);
      [deck[i],deck[j]]=[deck[j],deck[i]];
    }
    return deck;
  }
  if(level){
    const size=lightSize(level);
    const pool=Array.from({length:size*size},(_,i)=>i);
    const answer=[];
    let mask=all(size);
    for(let i=0;i<level+1;i++){
      const index=pool.splice(random(pool.length),1)[0];
      mask=flip(mask,index,size);answer.push(index);
    }
    if(mask===all(size)){mask=flip(mask,answer.pop(),size);}
    return {size,mask,answer};
  }
  // Start with every firefly lit and apply reversible moves.
  let mask=511;
  for(let i=0;i<5;i++)mask=toggle(mask,random(9));
  return mask===511?toggle(mask,4):mask;
}
// Numeric masks are retained for existing saved rounds. Larger boards need
// more than 32 bits. Store them as one character per square in reading order.
export const all=size=>size>5?"1".repeat(size*size):(1<<(size*size))-1;
export const litAt=(mask,index)=>typeof mask==="string"?mask[index]==="1":!!(mask&(1<<index));
export function flip(mask,i,n){
  if(typeof mask==="string"){
    const rows=mask.split("");
    const invert=j=>{rows[j]=rows[j]==="1"?"0":"1";};
    invert(i);
    if(i%n)invert(i-1);
    if(i%n<n-1)invert(i+1);
    if(i>=n)invert(i-n);
    if(i<n*(n-1))invert(i+n);
    return rows.join("");
  }
  return mask^(1<<i)^(i%n?1<<(i-1):0)^(i%n<n-1?1<<(i+1):0)
    ^(i>=n?1<<(i-n):0)^(i<n*(n-1)?1<<(i+n):0);
}
export function toggle(mask,i){
  return mask ^ (1<<i) ^ (i%3?1<<(i-1):0) ^ (i%3<2?1<<(i+1):0)
    ^ (i>=3?1<<(i-3):0) ^ (i<6?1<<(i+3):0);
}
export function solved(mode,initial,moves){
  if(!Array.isArray(moves)||!moves.length||moves.length>1024||
    moves.some(i=>!Number.isInteger(i)||i<0||i>=(mode==="pairs"?initial.length:(initial.size||3)**2)))return false;
  if(mode==="lights")return initial.size?moves.reduce((m,i)=>flip(m,i,initial.size),initial.mask)===all(initial.size):moves.reduce(toggle,initial)===511;
  if(mode!=="pairs"||moves.length%2)return false;
  const found=new Set();
  for(let i=0;i<moves.length;i+=2){
    const a=moves[i],b=moves[i+1];
    if(a===b||found.has(a)||found.has(b))return false;
    if(initial[a]===initial[b]){found.add(a);found.add(b);}
  }
  return found.size===initial.length;
}