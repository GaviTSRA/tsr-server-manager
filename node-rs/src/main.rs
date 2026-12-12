use std::collections::HashMap;
use std::sync::Arc;

use bollard::Docker;
use dotenvy::dotenv;
use sqlx::postgres::PgPoolOptions;
use sqlx::{Pool, Postgres};
use tokio::sync::Mutex;
use tokio::task::JoinHandle;
use tonic_middleware::InterceptorFor;

use crate::grpc::proto::auth::auth_server::AuthServer;
use crate::grpc::proto::node::node_server::NodeServer;
use crate::grpc::proto::server::server_server::ServerServer;
use crate::grpc::proto::server_limits::server_limits_server::ServerLimitsServer;
use crate::grpc::proto::server_power::server_power_server::ServerPowerServer;
use crate::server_types::{ServerType, load_server_types};

mod db;
mod grpc;
mod middleware;
mod server_types;
mod server_util;
mod server_watch;

#[derive(Clone)]
pub struct App {
    db: Pool<Postgres>,
    server_types: Vec<ServerType>,
    password: String,
    docker: Docker,
    watch_tasks: HashMap<String, Arc<JoinHandle<()>>>,
}

type State = Arc<Mutex<App>>;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenv().expect("Failed to load .env");
    if std::env::var("SERVERS_DIRECTORY").is_err() {
        return Err("SERVERS_DIRECTORY environment variable is not set".into());
    }
    if std::env::var("DATABASE_URL").is_err() {
        return Err("DATABASE_URL environment variable is not set".into());
    }

    println!("Connecting to db...");
    let db = PgPoolOptions::new()
        .max_connections(5)
        .connect(&std::env::var("DATABASE_URL").unwrap())
        .await?;
    println!("Connected to db");

    println!("Connecting to docker...");
    let docker = Docker::connect_with_local_defaults().expect("Cannot connect to docker");
    println!("Connected to docker");

    println!("Loading server types...");
    let server_types = load_server_types();
    println!("Loaded {} server types", server_types.len());

    let addr = "0.0.0.0:8772".parse().unwrap();
    let app = Arc::new(Mutex::new(App {
        db,
        server_types,
        password: "PASSWORD".to_string(),
        docker,
        watch_tasks: HashMap::new(),
    }));

    let password = app.lock().await.password.clone();
    let auth_interceptor = middleware::auth::AuthInterceptor::new(password.clone());

    println!("Hosting...");
    tonic::transport::Server::builder()
        .add_service(AuthServer::new(app.clone()))
        .add_service(InterceptorFor::new(
            NodeServer::new(app.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerServer::new(app.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerPowerServer::new(app.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerLimitsServer::new(app.clone()),
            auth_interceptor.clone(),
        ))
        .serve(addr)
        .await?;

    Ok(())
}
