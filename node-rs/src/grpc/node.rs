use std::collections::HashMap;
use std::process::Command;
use std::time::SystemTime;

use sqlx::types::Json;
use tonic::{Request, Response, Status};

use super::proto::common::ContainerStatus;
use super::proto::node::*;
use crate::State;
use crate::db::server::Server;
use crate::db::server::ServerOptions;
use crate::db::statistic::Statistic;
use crate::grpc::proto::node::servers_response::server::ResourceStats;

#[tonic::async_trait]
impl node_server::Node for State {
    async fn ping(&self, _: Request<()>) -> Result<Response<()>, Status> {
        Ok(Response::new(()))
    }

    async fn get_servers(&self, _: Request<()>) -> Result<Response<ServersResponse>, Status> {
        // TODO: Filter based on permissions
        let (docker, db) = {
            let app = self.lock().await;
            (app.docker.clone(), app.db.clone())
        };

        let servers = sqlx::query_as!(Server, "SELECT * FROM servers")
            .fetch_all(&db)
            .await
            .map_err(|e| Status::internal(format!("Failed to load servers: {e}")))?;

        let mut loaded_servers = vec![];
        for server in servers {
            let inspect = if let Some(container_id) = &server.container_id {
                Some(docker.inspect_container(container_id, None).await.unwrap())
            } else {
                None
            };

            // TODO: Check 'status' permission
            let statistics = sqlx::query_as!(
                Statistic,
                "
                SELECT * FROM statistics
                WHERE server_id = $1
                ORDER BY timestamp DESC
                LIMIT 50
            ",
                server.id
            )
            .fetch_all(&db)
            .await
            .unwrap();

            let stats = statistics
                .iter()
                .map(|stats| ResourceStats {
                    timestamp: Some(SystemTime::from(stats.timestamp).into()),
                    cpu: stats.cpu as f64,
                    ram: stats.ram as f64,
                })
                .collect::<Vec<ResourceStats>>();
            loaded_servers.push(servers_response::Server {
                id: server.id.to_string(),
                container_id: server.container_id.clone(),
                name: server.name.clone(),
                status: ContainerStatus::from(inspect) as i32,
                r#type: server.server_type.clone(),
                recent_stats: stats,
            });
        }
        Ok(Response::new(ServersResponse {
            servers: loaded_servers,
        }))
    }

    async fn get_server_types(
        &self,
        _: Request<()>,
    ) -> Result<Response<ServerTypesResponse>, Status> {
        let server_types = {
            let app = self.lock().await;
            app.server_types.clone()
        };

        Ok(Response::new(ServerTypesResponse {
            server_types: server_types
                .into_iter()
                .map(|server_type| server_type.manifest)
                .collect(),
        }))
    }

    async fn create_server(
        &self,
        request: Request<CreateServerRequest>,
    ) -> Result<Response<()>, Status> {
        let (server_types, db) = {
            let app = self.lock().await;
            (app.server_types.clone(), app.db.clone())
        };

        let req = request.into_inner();

        let server_type = server_types
            .iter()
            .find(|server_type| server_type.manifest.id == req.r#type)
            .ok_or(Status::not_found("Servertype not found"))?;

        let mut options = HashMap::new();
        for (id, option) in &server_type.manifest.options {
            options.insert(id.clone(), option.default.clone());
        }

        sqlx::query!(
            "
            INSERT INTO servers (owner_id, name, server_type, options, ports, cpu_limit, ram_limit)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ",
            uuid::Uuid::parse_str(&req.user_id).unwrap(),
            req.name,
            server_type.manifest.id.clone(),
            ServerOptions(Json(options)) as ServerOptions,
            &vec![],
            1.0,
            1024
        )
        .execute(&db)
        .await
        .map_err(|e| Status::internal(format!("Failed to insert server: {e}")))?;

        Ok(Response::new(()))
    }

    async fn shutdown(&self, _: Request<()>) -> Result<Response<()>, Status> {
        // TODO: Node permissions?
        let status = Command::new("systemctl").arg("poweroff").status()?;

        if !status.success() {
            return Err(Status::internal("Failed to stop server"));
        }

        Ok(Response::new(()))
    }
}
