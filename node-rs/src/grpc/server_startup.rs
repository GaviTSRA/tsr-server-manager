use std::collections::HashMap;

use sqlx::types::Json;
use tonic::{Request, Response, Status};

use super::proto::common::ServerRequest;
use crate::{
    State,
    db::server::ServerOptions,
    grpc::proto::server_startup::{
        StartupReadResponse, StartupWriteRequest, server_startup_server,
    },
    server_util::{check_permission, log, resolve_server},
};

#[tonic::async_trait]
impl server_startup_server::ServerStartup for State {
    async fn read(
        &self,
        request: Request<ServerRequest>,
    ) -> Result<Response<StartupReadResponse>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "startup.read").await?;

        let mut options = HashMap::new();
        for (key, value) in server.options.iter() {
            options.insert(key.to_owned(), value.to_owned());
        }

        Ok(Response::new(StartupReadResponse { options }))
    }

    async fn write(&self, request: Request<StartupWriteRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "startup.write").await?;

        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        let mut options = HashMap::new();
        for (key, value) in server.options.iter() {
            options.insert(key.to_owned(), value.to_owned());
        }
        for (key, value) in req.options.iter() {
            // TODO Validate values
            options.insert(key.to_owned(), value.to_owned());
        }

        sqlx::query!(
            "
            UPDATE servers
            SET options = $1,
                needs_recreate = true
            WHERE id = $2
            ",
            ServerOptions(Json(options)) as ServerOptions,
            server.id
        )
        .execute(&db)
        .await
        .or(Err(Status::internal("Failed to update server")))?;

        log(
            &self,
            server.id,
            &req.user_id,
            format!("Update startup config: {:?}", req.options),
            true,
        )
        .await?;

        Ok(Response::new(()))
    }
}
