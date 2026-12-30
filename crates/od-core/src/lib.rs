//! Shared types for OpenDirectory: the directory model, the agent wire
//! protocol and the cross-platform policy engine.
//!
//! Everything in here is plain data plus pure functions so the server, the
//! agent and the CLI agree on exactly the same shapes.

pub mod access;
pub mod backup;
pub mod baselines;
pub mod cron;
pub mod manage;
pub mod model;
pub mod netwatch;
pub mod notify;
pub mod packets;
pub mod policy;
pub mod private_fs;
pub mod protection;
pub mod protocol;
pub mod release;
pub mod schedule;
pub mod scripts;
pub mod vuln;

pub use model::*;
