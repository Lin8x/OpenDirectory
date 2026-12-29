//! Device backups for the Android Endpoint Agent.
//!
//! Kotlin keeps what only Android can do: the connection to the Management
//! Server (its key can't leave the Android Keystore), permissions and
//! reading contacts. Everything else is the engine that computers use.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use anyhow::{bail, Context, Result};
use bytes::Bytes;
use jni::objects::{GlobalRef, JByteArray, JObject, JString, JValue};
use jni::sys::jstring;
use jni::{JNIEnv, JavaVM};
use od_backup::device::{Failure, From, Host, Item, Person, Runner};
use od_core::backup::{BackupPart, Content, DeviceJob, RestoreOptions};
use serde::Deserialize;
use uuid::Uuid;

struct Phone {
    vm: JavaVM,
    /// Backup.kt's `Host`.
    host: GlobalRef,
    dir: PathBuf,
    endpoint_id: String,
    name: String,
}

fn offline(e: impl std::fmt::Display) -> Failure {
    Failure { status: None, message: e.to_string() }
}

impl Phone {
    /// `Host.call`: the HTTP status (0 when no server answered) in the first
    /// two bytes, then the body or the error message.
    fn send(&self, method: &str, path: &str, body: Option<&[u8]>, json: bool) -> Result<Bytes, Failure> {
        let raw = self.java(|env| {
            let (m, p) = (env.new_string(method)?, env.new_string(path)?);
            let b = match body {
                Some(b) => JObject::from(env.byte_array_from_slice(b)?),
                None => JObject::null(),
            };
            let args = [JValue::Object(&m), JValue::Object(&p), JValue::Object(&b), JValue::Bool(json as u8)];
            let r = env.call_method(&self.host, "call", "(Ljava/lang/String;Ljava/lang/String;[BZ)[B", &args)?.l()?;
            env.convert_byte_array(JByteArray::from(r))
        });
        let raw = raw.map_err(offline)?;
        if raw.len() < 2 {
            return Err(offline("no answer"));
        }
        let (status, body) = (u16::from_be_bytes([raw[0], raw[1]]), Bytes::from(raw).slice(2..));
        match status {
            200..=299 => Ok(body),
            _ => Err(Failure { status: (status > 0).then_some(status), message: String::from_utf8_lossy(&body).into_owned() }),
        }
    }

    fn java<T>(&self, f: impl FnOnce(&mut JNIEnv) -> jni::errors::Result<T>) -> Result<T> {
        let mut env = self.vm.attach_current_thread().context("attach to Android")?;
        let r = env.with_local_frame(16, |env| f(env));
        if env.exception_check().unwrap_or(false) {
            let _ = env.exception_clear();
        }
        Ok(r?)
    }
}

/// What `Host.items` says about one kind of content.
#[derive(Deserialize)]
struct Found {
    content: Content,
    #[serde(default)]
    paths: Vec<PathBuf>,
    #[serde(default)]
    exclude: Vec<String>,
    /// Why it can't be backed up.
    #[serde(default)]
    problem: String,
}

impl Host for Phone {
    fn data_dir(&self) -> PathBuf {
        self.dir.clone()
    }
    fn endpoint_id(&self) -> String {
        self.endpoint_id.clone()
    }
    fn hostname(&self) -> String {
        self.name.clone()
    }
    fn call(&self, method: &str, path: &str, body: Option<Bytes>) -> Result<Bytes, Failure> {
        self.send(method, path, body.as_deref(), false)
    }
    fn post(&self, path: &str, body: &serde_json::Value) -> Result<(), Failure> {
        self.send("POST", path, Some(body.to_string().as_bytes()), true).map(|_| ())
    }
    fn items(&self, job: &DeviceJob, problems: &mut Vec<String>) -> Vec<Item> {
        let wanted = serde_json::to_string(&job.contents).unwrap_or_default();
        let found = self.java(|env| {
            let w = env.new_string(&wanted)?;
            let r = env.call_method(&self.host, "items", "(Ljava/lang/String;)Ljava/lang/String;", &[JValue::Object(&w)])?.l()?;
            Ok(String::from(env.get_string(&JString::from(r))?))
        });
        let found: Vec<Found> = match found.and_then(|t| Ok(serde_json::from_str(&t)?)) {
            Ok(f) => f,
            Err(e) => {
                problems.push(format!("{e:#}"));
                return vec![];
            }
        };
        let mut items = vec![];
        for f in found {
            if !f.problem.is_empty() {
                problems.push(f.problem);
            }
            if !f.paths.is_empty() {
                let exclude = f.exclude.into_iter().chain(job.exclude.iter().cloned()).collect();
                items.push(Item { content: f.content, name: String::new(), from: From::Paths { paths: f.paths, exclude } });
            }
        }
        items
    }
    fn people(&self) -> Vec<Person> {
        vec![]
    }
    fn install_apps(&self, _: &str, _: bool) -> String {
        "Apps can't be installed from a backup on Android.".into()
    }
}

/// One for the whole process, so two calls never write the same files.
static RUNNER: Mutex<Option<(String, Arc<Runner>)>> = Mutex::new(None);

#[derive(Deserialize)]
struct Start {
    dir: PathBuf,
    endpoint_id: String,
    name: String,
}

#[derive(Deserialize)]
struct Restore {
    repo_id: Uuid,
    parts: Vec<BackupPart>,
    #[serde(default)]
    path: String,
    #[serde(default)]
    options: RestoreOptions,
}

fn run(env: &mut JNIEnv, host: &JObject, start: &str, op: &str, arg: &str) -> Result<String> {
    let runner = {
        let mut g = RUNNER.lock().unwrap_or_else(|p| p.into_inner());
        match &*g {
            // Another enrollment is another device.
            Some((s, r)) if s == start => r.clone(),
            _ => {
                let s: Start = serde_json::from_str(start)?;
                std::fs::create_dir_all(&s.dir)?;
                let phone =
                    Phone { vm: env.get_java_vm()?, host: env.new_global_ref(host)?, dir: s.dir, endpoint_id: s.endpoint_id, name: s.name };
                let r = Arc::new(Runner::new(Arc::new(phone)));
                *g = Some((start.into(), r.clone()));
                r
            }
        }
    };
    Ok(match op {
        "set_jobs" => runner.set_jobs(&serde_json::from_str::<Vec<DeviceJob>>(arg)?).to_string(),
        "pending" => runner.pending().to_string(),
        "pass" => {
            runner.pass();
            String::new()
        }
        "restore" => {
            let r: Restore = serde_json::from_str(arg)?;
            runner.restore(r.repo_id, &r.parts, &r.path, &r.options)?
        }
        _ => bail!("unknown operation {op}"),
    })
}

/// `Backup.native(host, start, op, arg)`. Throws an IOException when it fails.
#[no_mangle]
pub extern "system" fn Java_dev_opendirectory_agent_Backup_native<'l>(
    mut env: JNIEnv<'l>,
    _this: JObject<'l>,
    host: JObject<'l>,
    start: JString<'l>,
    op: JString<'l>,
    arg: JString<'l>,
) -> jstring {
    let text = |env: &mut JNIEnv, s: &JString| -> Result<String> { Ok(env.get_string(s)?.into()) };
    // A panic must not cross into Java.
    let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let (start, op, arg) = (text(&mut env, &start)?, text(&mut env, &op)?, text(&mut env, &arg)?);
        let out = run(&mut env, &host, &start, &op, &arg)?;
        Ok(env.new_string(out)?.into_raw())
    }))
    .unwrap_or_else(|_| Err(anyhow::anyhow!("the backup engine stopped unexpectedly")));
    match res {
        Ok(s) => s,
        Err(e) => {
            let _ = env.throw_new("java/io/IOException", format!("{e:#}"));
            std::ptr::null_mut()
        }
    }
}
