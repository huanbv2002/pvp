const u16=(b,p)=>b.getUint16(p,true),u32=(b,p)=>b.getUint32(p,true);
export function parseTables(buffer){
  const b=new DataView(buffer), bytes=new Uint8Array(buffer), text=new TextDecoder();
  if(text.decode(bytes.slice(0,8))!=='BR2TABLE'||u32(b,8)!==1)throw Error('Invalid tables.okt');
  const tables=new Map();let p=16;
  for(let i=0;i<u32(b,12);i++){
    const n=bytes[p++],name=text.decode(bytes.slice(p,p+n));p+=n;
    const code=bytes[p],rec=u16(b,p+1),count=u32(b,p+3),origin=u32(b,p+7),len=u32(b,p+11);p+=15;
    const size=[1,1,2,2,4,rec][code];
    if(!size||len!==count*size||p+len>bytes.length)throw Error('Invalid table '+name);
    tables.set(name,{offset:p,bytes:bytes.slice(p,p+len),count,size,origin});p=(p+len+3)&~3;
  }
  return tables;
}
