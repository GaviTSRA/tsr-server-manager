use std::pin::Pin;
use std::time::Duration;

use bollard::query_parameters::AttachContainerOptionsBuilder;
use chrono::Utc;
use futures::{Stream, StreamExt};
use tokio::io::AsyncWriteExt;
use tokio::sync::mpsc;
use tokio_stream::wrappers::ReceiverStream;
use tonic::{Request, Response, Status};

use super::proto::common::{ContainerStatus, ServerRequest};
use super::proto::server::*;
use crate::State;
use crate::db::statistic::Statistic;
use crate::server_util::{check_permission, log, resolve_server};

#[tonic::async_trait]
impl server_server::Server for State {
    async fn info(
        &self,
        request: Request<ServerRequest>,
    ) -> Result<Response<ServerInfoResponse>, Status> {
        let docker = {
            let app = self.lock().await;
            app.docker.clone()
        };

        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        let inspect = if let Some(container_id) = &server.container_id {
            Some(docker.inspect_container(container_id, None).await.unwrap())
        } else {
            None
        };
        Ok(Response::new(ServerInfoResponse {
            id: server.id.to_string(),
            name: server.name,
            container_id: server.container_id,
            r#type: server.server_type,
            status: ContainerStatus::from(inspect) as i32,
            install_steps: server
                .install_steps
                .iter()
                .map(|entry| entry.into())
                .collect(),
        }))
    }

    type StatsStream = Pin<Box<dyn Stream<Item = Result<StatsResponse, Status>> + Send>>;
    async fn stats(
        &self,
        request: Request<ServerRequest>,
    ) -> Result<Response<Self::StatsStream>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "status").await?;

        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        let (tx, rx) = mpsc::channel(128);

        // TODO: Check limits permission
        // TODO: Check cleanup
        tokio::spawn(async move {
            let initial_stats = sqlx::query_as!(
                Statistic,
                "
                SELECT * FROM statistics
                WHERE server_id = $1
                ORDER BY timestamp DESC
                LIMIT 50;
                ",
                &server.id
            )
            .fetch_all(&db)
            .await
            .unwrap();

            let mut last_timestamp = if let Some(first) = initial_stats.first() {
                first.timestamp
            } else {
                Utc::now()
            };

            for stat in initial_stats {
                if tx.send(Ok(stat.into())).await.is_err() {
                    break;
                }
            }

            'poll: loop {
                let new_stats = sqlx::query_as!(
                    Statistic,
                    "
                    SELECT * FROM statistics
                    WHERE server_id = $1 AND timestamp > $2
                    ORDER BY timestamp DESC
                ",
                    &server.id,
                    &last_timestamp
                )
                .fetch_all(&db)
                .await
                .unwrap();

                if let Some(first) = new_stats.first() {
                    last_timestamp = first.timestamp
                }

                for stat in new_stats {
                    if tx.send(Ok(stat.into())).await.is_err() {
                        break 'poll;
                    }
                }
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
        });

        Ok(Response::new(Box::pin(ReceiverStream::new(rx))))
    }

    type ConsoleLogsStream =
        Pin<Box<dyn Stream<Item = Result<ConsoleLogsResponse, Status>> + Send>>;
    async fn console_logs(
        &self,
        request: Request<ServerRequest>,
    ) -> Result<Response<Self::ConsoleLogsStream>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "console.read").await?;

        let docker = {
            let app = self.lock().await;
            app.docker.clone()
        };

        let container_id = server
            .container_id
            .ok_or(Status::not_found("Server has no container"))?;

        let (tx, rx) = mpsc::channel(128);

        let docker = docker.clone();
        tokio::spawn(async move {
            let mut logs = docker
                .attach_container(
                    &container_id,
                    Some(
                        AttachContainerOptionsBuilder::new()
                            .stdout(true)
                            .logs(true)
                            .stderr(true)
                            .stream(true)
                            .build(),
                    ),
                )
                .await
                .unwrap();

            while let Some(line) = logs.output.next().await {
                if tx
                    .send(Ok(ConsoleLogsResponse {
                        log: line.unwrap().to_string(),
                    }))
                    .await
                    .is_err()
                {
                    break;
                }
            }
        });

        Ok(Response::new(Box::pin(ReceiverStream::new(rx))))
    }

    async fn run(&self, request: Request<RunRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "console.write").await?;

        let docker = {
            let app = self.lock().await;
            app.docker.clone()
        };

        let container_id = server
            .container_id
            .ok_or(Status::not_found("Server has no container"))?;

        let mut stdin = docker
            .attach_container(
                &container_id,
                Some(
                    AttachContainerOptionsBuilder::new()
                        .stdout(false)
                        .logs(false)
                        .stderr(false)
                        .stream(true)
                        .stdin(true)
                        .build(),
                ),
            )
            .await
            .unwrap()
            .input;

        let mut payload = req.command.clone().into_bytes();
        if !payload.ends_with(b"\n") {
            payload.push(b'\n');
        }

        stdin.write_all(&payload).await.unwrap();
        stdin.flush().await.unwrap();

        log(
            &self,
            server.id,
            &req.user_id,
            format!("Run command: {:?}", req.command),
            true,
        )
        .await?;

        Ok(Response::new(()))
    }
}
