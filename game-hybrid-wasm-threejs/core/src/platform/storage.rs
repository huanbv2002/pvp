pub fn read_capped(p:&std::path::Path, cap:usize)->Result<Vec<u8>,String> {
 let b=std::fs::read(p).map_err(|e|e.to_string())?;
 if b.len()>cap { return Err("file too large".into()); } Ok(b)
}
