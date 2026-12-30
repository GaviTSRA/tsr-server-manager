use tonic::{Request, Response, Status};

use super::proto::common::ServerRequest;
use crate::{
    State,
    grpc::proto::server_network::{
        NetworkReadResponse, NetworkWriteRequest, server_network_server,
    },
    server_util::{check_permission, log, resolve_server},
};

#[tonic::async_trait]
impl server_network_server::ServerNetwork for State {
    async fn read(
        &self,
        request: Request<ServerRequest>,
    ) -> Result<Response<NetworkReadResponse>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "network.read").await?;

        Ok(Response::new(NetworkReadResponse {
            ports: server.ports,
        }))
    }

    async fn write(&self, request: Request<NetworkWriteRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "network.write").await?;

        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        sqlx::query!(
            "
            UPDATE servers
            SET ports = $1,
                needs_recreate = true
            WHERE id = $2
            ",
            &req.ports,
            server.id
        )
        .execute(&db)
        .await
        .or(Err(Status::internal("Failed to update server")))?;

        log(
            &self,
            server.id,
            &req.user_id,
            format!("Update network config: {:?}", req.ports),
            true,
        )
        .await?;

        Ok(Response::new(()))
    }
}
