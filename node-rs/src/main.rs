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
use crate::grpc::proto::server_logs::server_logs_server::ServerLogsServer;
use crate::grpc::proto::server_network::server_network_server::ServerNetworkServer;
use crate::grpc::proto::server_power::server_power_server::ServerPowerServer;
use crate::grpc::proto::server_startup::server_startup_server::ServerStartupServer;
use crate::grpc::proto::server_users::server_users_server::ServerUsersServer;
use crate::permissions::register_default_permissions;
use crate::server_types::{ServerType, load_server_types};
use crate::server_watch::resume_watch_tasks;

mod db;
mod grpc;
mod middleware;
mod permissions;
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

    println!("Registering permissions");
    register_default_permissions(&db).await;
    println!("Done");

    let addr = "0.0.0.0:8772".parse().unwrap();
    let state = Arc::new(Mutex::new(App {
        db,
        server_types,
        password: "PASSWORD".to_string(),
        docker,
        watch_tasks: HashMap::new(),
    }));

    println!("Resuming watch tasks...");
    resume_watch_tasks(&state).await;
    {
        let app = state.lock().await;
        println!("Resumed {} watch tasks", app.watch_tasks.len());
    }

    let password = state.lock().await.password.clone();
    let auth_interceptor = middleware::auth::AuthInterceptor::new(password.clone());

    println!("Hosting...");
    tonic::transport::Server::builder()
        .add_service(AuthServer::new(state.clone()))
        .add_service(InterceptorFor::new(
            NodeServer::new(state.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerServer::new(state.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerPowerServer::new(state.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerLimitsServer::new(state.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerStartupServer::new(state.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerNetworkServer::new(state.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerLogsServer::new(state.clone()),
            auth_interceptor.clone(),
        ))
        .add_service(InterceptorFor::new(
            ServerUsersServer::new(state.clone()),
            auth_interceptor.clone(),
        ))
        .serve(addr)
        .await?;

    Ok(())
}
