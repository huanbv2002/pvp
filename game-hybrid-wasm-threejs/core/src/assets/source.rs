use std::path::{Path,PathBuf};
pub const BR1_PREFIX:&str="br1/";
pub const TABLES:&str="engine/tables.okt";
#[derive(Clone)]
pub struct Assets { root:PathBuf }
impl Assets {
    pub fn new(root:impl Into<PathBuf>)->Self { Self{root:root.into()} }
    pub fn root(&self)->&Path { &self.root }
    pub fn br1(&self)->Option<Self> { None }
    pub fn q3(&self)->Option<Self> { None }
    pub async fn load(&self,rel:&str)->Result<Vec<u8>,String> { crate::bridge::file(rel) }
    pub fn route<'a>(&self, rel: &'a str) -> Option<(Assets, &'a str)> {
        match rel.strip_prefix(BR1_PREFIX) {
            Some(r) => self.br1().map(|a| (a, r)),
            None => Some((self.clone(), rel)),
        }
    }

    pub async fn load_music(&self, rel: &str) -> Result<Vec<u8>, String> {
        if let Some(stem) = rel.strip_suffix(".mp3") {
            let xa = format!("{stem}.xa");
            if let Ok(b) = self.load(&xa).await {
                match crate::formats::xa::parse(&b) {
                    Ok(_) => return Ok(b),
                    Err(e) => log::warn!("{xa}: {e}: the MP3 instead"),
                }
            }
        }
        self.load(rel).await
    }

    /// A fetched file (`session::Request::Fetch`'s name): `load_music` from the data `route` gives (engine addition, the
    /// the import S10).
    pub async fn fetch(&self, rel: &str) -> Result<Vec<u8>, String> {
        let (a, r) = self.route(rel).ok_or_else(|| format!("{rel}: no data of the imported game"))?;
        a.load_music(r).await
    }

    /// The game's static tables (`engine/tables.okt`, `formats::tables`): None when the data has none (converted before
    /// they were written; also a file without the table magic, as a web host's page for a missing file is) or the file
    /// does not parse or lacks a table every game has (`tables::REQUIRED`; logged).
    pub async fn tables(&self) -> Option<crate::formats::tables::Tables> {
        use crate::formats::tables::{MAGICS, REQUIRED, Tables};
        let b = self.load(TABLES).await.ok()?;
        if !MAGICS.iter().any(|m| b.starts_with(&m[..])) {
            return None;
        }
        Tables::parse(&b).and_then(|t| t.require(REQUIRED).map(|_| t)).inspect_err(|e| log::warn!("{e}")).ok()
    }

    /// The main game's static tables: `engine/tables.okt` when it holds every table of `tables::BR2` in its shape and
    /// the game's text, which it installs with the fonts and the number tables (`text::install`, `output::font::install`,
    /// `game_tables::install`); Err asking for a new conversion otherwise (data converted
    /// before it was written, or a partial file).
    pub async fn br2_tables(&self) -> Result<crate::formats::tables::Tables, String> {
        let t = self.tables().await.ok_or("no engine/tables.okt (convert the game data again)")?;
        t.require_layout(&crate::formats::tables::BR2)?;
        super::text::install(super::text::Game::Br2, &t)?;
        crate::output::font::install(t.get(crate::output::font::METRICS)?.bytes());
        super::game_tables::install(&t);
        Ok(t)
    }

    /// The imported game's static tables (this `Assets` on its install): `engine/tables.okt` when it holds the imported game's
    /// tables (`Tables::require_br1`: every table of `tables::BR1`, the clips and their ranges) and its text, which it
    /// installs; Err asking for a new conversion otherwise.
    pub async fn br1_tables(&self) -> Result<crate::formats::tables::Tables, String> {
        let t = self.tables().await.ok_or("no engine/tables.okt (convert the game data again)")?;
        t.require_br1()?;
        super::text::install(super::text::Game::Br1, &t)?;
        Ok(t)
    }

    pub async fn load_json(&self, rel: &str) -> Result<serde_json::Value, String> {
        let b = self.load(rel).await?;
        serde_json::from_slice(&b).map_err(|e| format!("{rel}: {e}"))
    }
}

