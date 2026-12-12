use bollard::Docker;
use dotenvy::dotenv;
use sqlx::postgres::PgPoolOptions;
use sqlx::{Pool, Postgres, query_as};
use tonic::Status;
use tonic_middleware::InterceptorFor;

use crate::db::server::Server;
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

#[derive(Clone)]
pub struct App {
    db: Pool<Postgres>,
    server_types: Vec<ServerType>,
    password: String,
    docker: Docker,
}

impl App {
    async fn resolve_server(&self, server_id: &str) -> Result<Server, Status> {
        let server = query_as!(
            Server,
            "SELECT * FROM servers WHERE id = $1",
            uuid::Uuid::parse_str(server_id).or(Err(Status::invalid_argument("Malformed uuid")))?
        )
        .fetch_one(&self.db)
        .await
        .or(Err(Status::not_found("Failed to requests server")))?;

        Ok(server)
    }

    fn resolve_server_type(&self, server: &Server) -> Result<&ServerType, Status> {
        match self
            .server_types
            .iter()
            .find(|server_type| server_type.manifest.id == server.server_type)
        {
            Some(server_type) => Ok(server_type),
            None => Err(Status::internal("Failed to find server type")),
        }
    }
}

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
    let app = App {
        db,
        server_types,
        password: "PASSWORD".to_string(),
        docker,
    };

    let auth_interceptor = middleware::auth::AuthInterceptor::new(app.password.clone());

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
