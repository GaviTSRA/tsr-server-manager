use sqlx::query_as;
use tonic::{Request, Response, Status};

use super::proto::common::ServerRequest;
use crate::{
    State,
    db::logs::Log,
    grpc::proto::server_logs::{LogsReadResponse, server_logs_server},
    server_util::resolve_server,
};

#[tonic::async_trait]
impl server_logs_server::ServerLogs for State {
    async fn read(
        &self,
        request: Request<ServerRequest>,
    ) -> Result<Response<LogsReadResponse>, Status> {
        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;

        let entries = query_as!(
            Log,
            "SELECT * FROM logs WHERE server_id = $1 ORDER BY timestamp DESC",
            server.id
        )
        .fetch_all(&db)
        .await
        .or(Err(Status::internal("Failed to read logs")))?;

        Ok(Response::new(LogsReadResponse {
            entries: entries.iter().map(|entry| entry.into()).collect(),
        }))
    }
}
