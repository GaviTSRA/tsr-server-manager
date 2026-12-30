use tonic::{Request, Response, Status};

use super::proto::common::ServerRequest;
use crate::{
    State,
    db::restart_policy::RestartPolicy,
    grpc::proto::server_limits::{
        LimitsReadResponse, LimitsWriteRequest, RestartPolicy as ProtoRestartPolicy,
        server_limits_server,
    },
    server_util::{check_permission, log, resolve_server},
};

#[tonic::async_trait]
impl server_limits_server::ServerLimits for State {
    async fn read(
        &self,
        request: Request<ServerRequest>,
    ) -> Result<Response<LimitsReadResponse>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "limits.read").await?;

        Ok(Response::new(LimitsReadResponse {
            cpu: server.cpu_limit,
            ram: server.ram_limit,
            restart_policy: match server.restart_policy {
                RestartPolicy::No => ProtoRestartPolicy::No as i32,
                RestartPolicy::UnlessStopped => ProtoRestartPolicy::UnlessStopped as i32,
                RestartPolicy::OnFailure => ProtoRestartPolicy::OnFailure as i32,
                RestartPolicy::Always => ProtoRestartPolicy::Always as i32,
            },
            restart_retry_count: server.restart_retry_count,
        }))
    }

    async fn write(&self, request: Request<LimitsWriteRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "limits.write").await?;

        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        let restart_policy = if let Some(policy) = req.restart_policy {
            match ProtoRestartPolicy::try_from(policy)
                .or(Err(Status::invalid_argument("Invalid restart policy")))?
            {
                ProtoRestartPolicy::No => Some(RestartPolicy::No),
                ProtoRestartPolicy::OnFailure => Some(RestartPolicy::OnFailure),
                ProtoRestartPolicy::UnlessStopped => Some(RestartPolicy::UnlessStopped),
                ProtoRestartPolicy::Always => Some(RestartPolicy::Always),
            }
        } else {
            None
        };

        sqlx::query!(
            "
            UPDATE servers
            SET cpu_limit = COALESCE($1, cpu_limit),
                ram_limit = COALESCE($2, ram_limit),
                restart_policy = COALESCE($3, restart_policy),
                restart_retry_count = COALESCE($4, restart_retry_count),
                needs_recreate = true
            WHERE id = $5
            ",
            req.cpu,
            req.ram,
            restart_policy,
            req.restart_retry_count,
            server.id
        )
        .execute(&db)
        .await
        .or(Err(Status::internal("Failed to update server")))?;

        log(
            &self,
            server.id,
            &req.user_id,
            format!("Update limits: {:?}", req),
            true,
        )
        .await?;

        Ok(Response::new(()))
    }
}
