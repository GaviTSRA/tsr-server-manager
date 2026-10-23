use std::collections::HashMap;

use sqlx::types::Json;
use tonic::{Request, Response, Status};

use super::proto::common::ContainerStatus;
use super::proto::node::*;
use crate::App;
use crate::db::server::Server;
use crate::db::server::ServerOptions;

#[tonic::async_trait]
impl node_server::Node for App {
    async fn ping(&self, _: Request<()>) -> Result<Response<()>, Status> {
        Ok(Response::new(()))
    }

    async fn get_servers(&self, _: Request<()>) -> Result<Response<ServersResponse>, Status> {
        // TODO: Filter based on permissions
        let servers = sqlx::query_as!(Server, "SELECT * FROM servers")
            .fetch_all(&self.db)
            .await
            .map_err(|e| Status::internal(format!("Failed to load servers: {e}")))?;

        let mut loaded_servers = vec![];
        for server in servers {
            let inspect = if let Some(container_id) = &server.container_id {
                Some(
                    self.docker
                        .inspect_container(container_id, None)
                        .await
                        .unwrap(),
                )
            } else {
                None
            };

            // TODO: Missing server stats
            loaded_servers.push(servers_response::Server {
                id: server.id.to_string(),
                container_id: server.container_id.clone(),
                name: server.name.clone(),
                status: ContainerStatus::from(inspect) as i32,
                r#type: server.server_type.clone(),
                recent_stats: vec![],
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
        Ok(Response::new(ServerTypesResponse {
            server_types: self
                .server_types
                .clone()
                .into_iter()
                .map(|server_type| server_type.manifest)
                .collect(),
        }))
    }

    async fn create_server(
        &self,
        request: Request<CreateServerRequest>,
    ) -> Result<Response<()>, Status> {
        let req = request.into_inner();

        let server_type = self
            .server_types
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
        .execute(&self.db)
        .await
        .map_err(|e| Status::internal(format!("Failed to insert server: {e}")))?;

        Ok(Response::new(()))
    }
}
