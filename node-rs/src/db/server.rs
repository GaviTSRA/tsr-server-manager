use std::{
    collections::HashMap,
    ops::{Deref, DerefMut},
};

use sqlx::{prelude::Type, types::Json};

use crate::db::restart_policy::RestartPolicy;

#[derive(Clone, Debug, PartialEq, Eq, Type)]
#[sqlx(transparent)]
pub struct ServerOptions(pub Json<HashMap<String, String>>);

impl Deref for ServerOptions {
    type Target = HashMap<String, String>;

    fn deref(&self) -> &Self::Target {
        &self.0.0
    }
}

impl DerefMut for ServerOptions {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.0.0
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Server {
    pub id: uuid::Uuid,
    pub owner_id: uuid::Uuid,
    pub name: String,
    pub server_type: String,
    pub container_id: Option<String>,
    pub needs_recreate: bool,
    pub options: ServerOptions,
    pub ports: Vec<i32>,
    pub cpu_limit: f32,
    pub ram_limit: i32,
    pub restart_policy: RestartPolicy,
    pub restart_retry_count: i32,
    // TODO metadata (rework?)
}
