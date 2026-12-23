#![recursion_limit = "256"]
#![allow(unexpected_cfgs)]
pub mod base;
pub mod platform;
pub mod formats;
pub mod assets;
pub mod output;
pub mod fight;
pub(crate) use platform::clock::{now, perf_now};
pub use platform::clock::clock_seed;
mod bridge;
