export function checksum(s){
 let hash=2166136261;
 const text=JSON.stringify([s.frame,s.lost,s.timer,s.walls,s.fighters.map(f=>[f.position,f.action,f.frame,f.hp,f.gauge,f.flags])]);
 for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
 return (hash>>>0).toString(16).padStart(8,'0');
}
