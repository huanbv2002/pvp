//! Browser ABI. All gameplay is stepped by the upstream Match.
use std::cell::RefCell;
use std::collections::HashMap;
use crate::assets::Assets;
use crate::fight::{sim::Match, fight_data::{self, Loaded}, rules::{Rules, Custom}, version::SIM_VERSION};
use serde_json::{json, Value};
thread_local! {
    static FILES: RefCell<HashMap<String, Vec<u8>>> = RefCell::new(HashMap::new());
    static GAME: RefCell<Option<(Loaded, Match)>> = const { RefCell::new(None) };
    static SPEED: RefCell<i32> = const { RefCell::new(100) };
    static DAMAGE: RefCell<i32> = const { RefCell::new(100) };
    static HITS: RefCell<Vec<Value>> = const { RefCell::new(Vec::new()) };
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}
pub(crate) fn file(path:&str)->Result<Vec<u8>,String>{
    FILES.with(|f| f.borrow().get(&path.to_ascii_lowercase()).cloned().ok_or_else(||format!("missing {path}")))
}
// Pointers are owned by the caller only between alloc and free. The JS adapter
// uses the exact allocation length and never retains a view across a WASM call.
#[unsafe(no_mangle)]
pub extern "C" fn br_alloc(n:usize)->*mut u8 {
    Box::into_raw(vec![0u8;n].into_boxed_slice()) as *mut u8
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn br_free(p:*mut u8,n:usize) {
    if !p.is_null() { unsafe { drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(p,n))); } }
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn br_file(p:*const u8,n:usize,d:*const u8,len:usize) {
    let name=unsafe { std::slice::from_raw_parts(p,n) };
    let bytes=unsafe { std::slice::from_raw_parts(d,len) };
    if let Ok(name)=std::str::from_utf8(name) {
        FILES.with(|f| f.borrow_mut().insert(name.to_ascii_lowercase(),bytes.to_vec()));
    }
}
fn read_string(p:*const u8,n:usize)->String {
    unsafe { std::str::from_utf8_unchecked(std::slice::from_raw_parts(p,n)).to_owned() }
}
fn output(v:Value) {
    OUT.with(|o| *o.borrow_mut()=serde_json::to_vec(&v).unwrap_or_default());
}
#[unsafe(no_mangle)]
pub extern "C" fn br_out_ptr()->*const u8 { OUT.with(|o|o.borrow().as_ptr()) }
#[unsafe(no_mangle)]
pub extern "C" fn br_out_len()->usize { OUT.with(|o|o.borrow().len()) }
#[unsafe(no_mangle)]
pub extern "C" fn br_init(a:*const u8,an:usize,b:*const u8,bn:usize,s:*const u8,sn:usize,cpu:u32,damage:i32)->i32 {
    HITS.with(|h|h.borrow_mut().clear());
    let a=read_string(a,an); let b=read_string(b,bn); let s=read_string(s,sn);
    let result=pollster::block_on(fight_data::load_match_with(&Assets::new(""),None,[&a,&b],[0,0],&s,false,SIM_VERSION));
    match result {
        Err(e)=>{output(json!({"error":e})); -1}
        Ok(data)=>{
            let mut m=Match::new(&data);
            m.cpu=[false,cpu!=0];
            m.configure(&data,rules());prepare(&mut m);
            let _=damage;DAMAGE.with(|v|*v.borrow_mut()=100);
            apply_damage_config(&data,&mut m);
            CHECKPOINT.with(|c|c.borrow_mut().clear());
            GAME.with(|g|*g.borrow_mut()=Some((data,m)));
            br_snapshot(); 0
        }
    }
}
// Diagnostic only. The hit result is captured before health() consumes the queue.
pub(crate) fn record_hit(a:usize,d:usize,r:&crate::fight::hit::HitResult,queued:i16) {
    HITS.with(|h|h.borrow_mut().push(json!({"attacker":a,"defender":d,
      "guarded":r.guarded,"damage":r.damage,"queued":queued,"chip":if r.guarded { (-(queued as i32)).max(0) } else { 0 },
      "level":r.level,"launch":r.launch})));
}
#[unsafe(no_mangle)]
pub extern "C" fn br_step(p1:u32,p2:u32) {
    br_probe(p1,p2); br_snapshot();
}
#[unsafe(no_mangle)]
pub extern "C" fn br_probe(p1:u32,p2:u32) -> *const i32 {
    HITS.with(|h|h.borrow_mut().clear());
    GAME.with(|g|if let Some((d,m))=g.borrow_mut().as_mut() {
        m.pads=[p1 as u16,p2 as u16]; m.tick(d); policy_tick(m); apply_damage_config(d,m);
    });
    GAME.with(|g| {
        let g=g.borrow();let (_,m)=g.as_ref().unwrap();
        let [a,b]=&m.fighters;
        let hit=HITS.with(|h|h.borrow().iter().any(|v|v["attacker"]==0 && v["guarded"]==false));
        PROBE.with(|p| {
            *p.borrow_mut()=[a.move_req as i32,a.anim.id as i32,a.o_dd as i32,hit as i32,b.o_ac as i32,
               a.gauge as i32,a.form as i32,a.flags[6] as i32,b.o_c2 as i32,a.anim.key as i32,
               crate::fight::duel::facing_left(a,m.cam.ang[1]) as i32,crate::fight::duel::facing_left(b,m.cam.ang[1]) as i32,
               a.s_14 as i32,b.move_req as i32,a.flags[0] as i32,a.pressed as i32];
            p.as_ptr().cast()
        })
    })
}
thread_local!{
    static PROBE:RefCell<[i32;16]>=const {RefCell::new([0;16])};
    static CHECKPOINT:RefCell<HashMap<u32,Match>>=RefCell::new(HashMap::new());
}
#[unsafe(no_mangle)]
pub extern "C" fn br_checkpoint(slot:u32,save:u32){
 if slot>=128{return}
 GAME.with(|g|if let Some((_,m))=g.borrow_mut().as_mut(){
  CHECKPOINT.with(|c|if save!=0{c.borrow_mut().insert(slot,m.clone());}else if let Some(v)=c.borrow().get(&slot){*m=v.clone();});
 });
}
#[unsafe(no_mangle)]
pub extern "C" fn br_cpu(on:u32) {
    GAME.with(|g|if let Some((_,m))=g.borrow_mut().as_mut(){m.set_cpu(1,on!=0);});
}
#[unsafe(no_mangle)]
pub extern "C" fn br_reset() {
    HITS.with(|h|h.borrow_mut().clear());
    GAME.with(|g|if let Some((d,m))=g.borrow_mut().as_mut(){
        let cpu=m.cpu; let mut next=Match::new(d); next.cpu=cpu;
        next.configure(d,rules());prepare(&mut next); apply_damage_config(d,&mut next); *m=next;
    }); br_snapshot();
}
// Optional customization. At 100% the upstream values are untouched.
fn apply_damage_config(d:&Loaded,m:&mut Match) {
    let pct=DAMAGE.with(|v|*v.borrow());
    if pct==100 {return}
    for (i,f) in m.fighters.iter_mut().enumerate() {
        f.o_fe=(i32::from(d.fighters[i].ani.param(8))*pct/100).clamp(0,32767) as i16;
        f.o_100=(i32::from(d.fighters[i].ani.param(9))*pct/100).clamp(0,32767) as i16;
    }
}
#[unsafe(no_mangle)]
pub extern "C" fn br_speed(pct:i32) { SPEED.with(|v|*v.borrow_mut()=pct.clamp(25,400)); }
pub(crate) fn attack_step(step:i16)->i16 {
    SPEED.with(|v| { let pct=*v.borrow(); if pct==100 { step } else { (i32::from(step)*pct/100).clamp(1,64) as i16 } })
}
// Original PS1 effect draw list, projected by the same GTE code as the upstream renderer.
fn effect_quads(d:&Loaded,m:&Match)->Vec<Value> {
    use crate::fight::fx::{hit_effects::Gte, native_tasks, move_effects};
    use crate::output::layout::{Viewport,Fit};
    let vp=Viewport::new([640,480],Fit::Classic);
    let gte=Gte::new(m.cam.view(&d.trig),m.cam.projection(&vp),vp.fov3d(),m.cam.ang[0] as i32);
    let mut models=m.vm.model_prims(&|p|gte.rtps(p).map(|q|(q.sx,q.sy,q.otz)));
    models.extend(native_tasks::prims(&m.fxn,&gte));
    models.extend(move_effects::prims(&m.fxn.mv,&gte,m.vm.buf));
    m.fx.quads(&gte,&m.vm.draws,&models).into_iter().map(|q|{
        let (tp,cl)=q.sheet.map(|s|(s.page.tpage() | (q.tpage & 0x60), (s.pal.y<<6)|(s.pal.x/16)))
            .unwrap_or((q.tpage,q.clut));
        json!({"pos":q.pos,"uv":q.uv,"rgb":q.rgb,"page":tp,"clut":cl,"textured":q.textured,"semi":q.semi})
    }).collect()
}
#[unsafe(no_mangle)]
pub extern "C" fn br_vram_ptr()->*const u16 {
    GAME.with(|g|g.borrow().as_ref().map_or(std::ptr::null(),|(d,_)|d.vram.words.as_ptr()))
}
fn snapshot(d:&Loaded,m:&Match)->Value {
    let fighters:Vec<Value>=m.fighters.iter().enumerate().map(|(i,f)|{
        let form=f.beast() as usize; let res=&d.fighters[i]; let model=&res.models[form];
        let globals=if f.pose_set {
            let l=crate::fight::anim::pose::locals(f,&res.skels[form],&d.trig,&d.tables.rsqrt_fn());
            crate::formats::gltf_model::pose_locals_globals(model,&l,&f.shape_render())
        } else {
            let clip=fight_data::clip_for_vs(model,&f.anim,d.clip_opp(1-i));
            let t=crate::fight::anim::playback::glb_time(f,&d.acts(i,1-i));
            crate::formats::gltf_model::pose_globals_scaled(model,clip,t,f.anim.mirror,&f.shape_render())
        };
        let o=f.draw_off;
        let xf=glam::Mat4::from_translation(glam::Vec3::new(o[0],-o[1],-o[2])/300.0)*m.transform(i);
        let joints:Vec<Value>=model.joints.iter().filter_map(|&j|globals.get(j).map(|v|json!([j,v.to_cols_array()]))).collect();
        let spheres=|k:usize|->Vec<Value>{res.ani.spheres(k).iter().filter_map(|s|f.parts.get(s.node as usize)
            .map(|p|json!({"p":p,"r":s.radius}))).collect()};
        let hits:Vec<Value>=f.hit_spheres.iter().filter_map(|s|f.parts.get(s.node as usize)
            .map(|p|json!({"p":p,"r":s.radius}))).collect();
        json!({"form":form,"code":res.code,"root":xf.to_cols_array(),"joints":joints,
          "position":f.m_t,"velocity":f.vel,"knockback":f.o_b2,"attackId":f.s_14,
          "status":f.o_00,"ring_out":f.o_00==0x81,"pastEdge":f.flags[3]&0x2000_0000!=0,"ringEvent":f.flags[6]&0x10_0000!=0,
          "edgeNodes":([2,4,7,10].map(|n|f.parts.get(n).copied().unwrap_or(f.m_t))),
          "hp":if f.ko||f.o_00==0x81 {0} else {(i32::from(f.o_b0)-i32::from(f.o_ac)).clamp(0,i32::from(f.o_b0))},"maxHp":f.o_b0,
          "gauge":f.gauge,"combo":f.o_dd,"ko":f.ko,"flags":f.flags,
          "permanentHp":if f.ko||f.o_00==0x81 {0} else {(i32::from(f.o_b0)-i32::from(f.o_ae)).clamp(0,i32::from(f.o_b0))},
          "hpRaw":f.o_ac,"permanentDamage":f.o_ae,"lastDamage":f.o_ca,
          "aniParams":[res.ani.param(5),res.ani.param(8),res.ani.param(9),res.ani.param(10),res.ani.param(11)],
          "held":f.held,"pressed":f.pressed,"released":f.prev & !f.held,"pad":f.pad_record,
          "facingLeft":crate::fight::duel::facing_left(f,m.cam.ang[1]),
          "action":f.move_req,"anim":f.anim.id,"key":f.anim.key,"frame":f.anim.c4,"duration":f.anim.c2,"recent":f.recent,"stun":f.o_c2,
          "guard":f.o_be,"grounded":f.flags[2]&0x80==0,"hits":hits,
          "hurt":spheres(2+form),"push":spheres(form),"hide":f.hand_hide[form]})
    }).collect();
    json!({"lost":m.round.lost,"need":m.round.need,"winner":m.round.winner,"modifiers":MODS.with(|m|m.get()),"frame":m.frame,"fighters":fighters,"round":m.round.index,"roundState":m.round.state,
      "ring":[m.world.stage.ring.hx,m.world.stage.ring.hz],"wallLock":m.world.stage.walls.lock,"timer":m.round.timer,"message":m.round.message.text(),"walls":{
        "hp":m.world.stage.walls.hp,"model":m.world.stage.walls.model,
        "offset":m.world.stage.walls.offset,"broke":m.world.stage.walls.broke},
      "camera":{"view":m.cam.view(&d.trig).to_cols_array(),"h":m.cam.h},
      "hits":HITS.with(|h|h.borrow().clone()),"sounds":m.sounds_started,"effects":effect_quads(d,m),"stage":d.stage_no,
      "banks":d.sound_banks.iter().map(|b|&b.0).collect::<Vec<_>>()})
}
#[unsafe(no_mangle)]
pub extern "C" fn br_snapshot() {
    GAME.with(|g|if let Some((d,m))=g.borrow().as_ref(){output(snapshot(d,m));});
}

// Node regression only. Set up a standing pair by the City fence, before any attack.
// No collision, health, hit, velocity or wall flags are forced.
#[unsafe(no_mangle)]
pub extern "C" fn br_city_setup(side:usize,distance:i16) {
    if side>3 || !(150..=700).contains(&distance) {return;}
    GAME.with(|g|if let Some((d,m))=g.borrow_mut().as_mut(){
        if d.stage_no>12 || m.frame!=340 || m.cpu[1] {return;}
        for (i,f) in m.fighters.iter_mut().enumerate(){
            let mut p=[0i16;3];
            let bound=if side<2 {m.world.stage.ring.hx}else{m.world.stage.ring.hz};
            p[if side<2 {0}else{2}]=(bound-distance-(1-i as i16)*330)*if side%2==0 {1}else{-1};
            f.pos=p; f.m_pos=p; f.m_t=p.map(i32::from);
            f.yaw_base=[[1024,-1024],[-1024,1024],[0,-2048],[-2048,0]][side][i];
            f.yaw=f.yaw_base;
        }
    });
}


// Debug only. Start from the normal match reset and idle ticks, then refill.
#[unsafe(no_mangle)]
pub extern "C" fn br_training_reset() {
    br_cpu(0);
    br_reset();
    GAME.with(|g|if let Some((d,m))=g.borrow_mut().as_mut(){
        for _ in 0..340 {m.tick(d);}
        for f in &mut m.fighters { f.gauge=0x3bff; }
    });
    HITS.with(|h|h.borrow_mut().clear());
    br_snapshot();
}

// Session policy lives outside the original serialized Match.
#[derive(Clone, Copy, serde::Serialize)]
struct FightModifiers {
    hp_mult:f32, atk_mult:f32, def_mult:f32, beast_gain_mult:f32, wall_dmg_mult:f32,
    hp_regen_red_mult:f32, enemy_ai_tier:f32, enemy_force_beast:bool, enemy_hp:f32,
    drain:f32, carry:f32, chip:f32, pve:bool, need:u8, seconds:i16, closed:bool,
}
impl Default for FightModifiers {
    fn default()->Self{Self{hp_mult:1.,atk_mult:1.,def_mult:1.,beast_gain_mult:1.,wall_dmg_mult:1.,
        hp_regen_red_mult:1.,enemy_ai_tier:1.,enemy_force_beast:false,enemy_hp:1.,drain:0.,carry:1.,
        chip:1.,pve:false,need:2,seconds:99,closed:false}}
}
thread_local!{
 static MODS:std::cell::Cell<FightModifiers>=std::cell::Cell::new(FightModifiers::default());
}
#[unsafe(no_mangle)]
pub extern "C" fn br_policy(mode:u32,ptr:*const u8,n:usize){
 let v:Value=serde_json::from_str(&read_string(ptr,n)).unwrap_or_default();
 let val=|k:&str|v[k].as_f64().unwrap_or(1.).clamp(0.05,12.) as f32;
 let mut x=FightModifiers::default();
 if mode==1 {
    x.pve=true;x.need=1;
    x.hp_mult=val("hp_mult");x.atk_mult=val("atk_mult");x.def_mult=val("def_mult");
    x.beast_gain_mult=val("beast_gain_mult");x.wall_dmg_mult=val("wall_dmg_mult");
    x.hp_regen_red_mult=val("hp_regen_red_mult");x.enemy_ai_tier=val("enemy_ai_tier");
    x.enemy_force_beast=v["enemy_force_beast"]==true;x.enemy_hp=val("enemy_hp");
    x.drain=v["drain"].as_f64().unwrap_or(0.).clamp(0.,0.5) as f32;
    x.carry=v["carry"].as_f64().unwrap_or(1.).clamp(0.001,1.) as f32;x.chip=val("chip");
 }else if mode==2{
    if v["bo"]==5{x.need=3}
    x.seconds=v["seconds"].as_i64().unwrap_or(99).clamp(20,180) as i16;
    x.closed=v["ringOut"]==false;
 }
 MODS.with(|m|m.set(x));br_speed(100);
}
fn rules()->Rules{
 let x=MODS.with(|m|m.get());
 Rules{need:x.need,time_limit:x.seconds*60,hp_pct:100,cpu_level:(128.*x.enemy_ai_tier).clamp(1.,255.) as u16,
       custom:Custom::normal(),practice:false,demo:false}
}
fn scaled(v:i16,k:f32)->i16{(v as f32*k).round().clamp(-32000.,32000.) as i16}
fn prepare(m:&mut Match){
 let x=MODS.with(|m|m.get());
 m.auto_rematch=false;
 if x.closed{m.world.stage.walls.hp=[-1;4];}
 if !x.pve{return}
 let [a,b]=&mut m.fighters;
 a.o_b0=scaled(a.o_b0,x.hp_mult);b.o_b0=scaled(b.o_b0,x.enemy_hp);
 a.o_ac=(a.o_b0-scaled(a.o_b0,x.carry).max(1)).max(0);a.o_ae=a.o_ac;a.o_aa=a.o_ac;
 if x.enemy_force_beast{b.form=0x11;b.gauge=0x3bff;}
}
pub(crate) fn pve_health(fs:&mut [crate::fight::fighter::Fighter],me:usize,rate:u16)->u16{
 let x=MODS.with(|m|m.get());
 if !x.pve{return rate}
 let f=&mut fs[me];
 if f.o_00!=1||f.o_ac<0||f.flags[3]&0x80_0000!=0{return rate}
 if me==0{
    if f.o_c8!=0{f.o_c8=scaled(f.o_c8,if f.o_c8<0{x.chip/x.def_mult}else{1./x.def_mult});}
    if f.o_d8>0{f.o_d8=scaled(f.o_d8,x.beast_gain_mult).min(0x3bff);}
    return (rate as f32*x.hp_regen_red_mult).round() as u16
 }
 if f.o_c8>0{
    f.o_c8=scaled(f.o_c8,x.atk_mult);
    f.o_b2=scaled(f.o_b2,1.+(x.wall_dmg_mult-1.)*0.15);
    let heal=scaled(f.o_c8.min((f.o_b0-f.o_ac).max(0)),x.drain);
    let a=&mut fs[0];
    if heal>0&&a.beast()&&!a.ko{a.o_ac=(a.o_ac-heal).max(0);a.o_ae=a.o_ae.min(a.o_ac);}
 }
 rate
}
pub(crate) fn wall_power(player:usize,pow:i16)->i16{
 let x=MODS.with(|m|m.get());
 if x.pve&&player==1{scaled(pow,x.wall_dmg_mult).min(9999)}else{pow}
}
fn policy_tick(m:&mut Match){
 let x=MODS.with(|m|m.get());
 if x.closed{m.world.stage.walls.hp=[-1;4];}
 if x.pve&&x.enemy_force_beast&&!m.fighters[1].ko{
   m.fighters[1].form=0x11;m.fighters[1].gauge=0x3bff;
 }
}
