use std::collections::HashMap;
use std::fs;
use std::path::Path;

use bollard::container::AttachContainerResults;
use bollard::plugin::{
    ContainerCreateBody, HostConfig, PortBinding, RestartPolicy, RestartPolicyNameEnum,
};
use bollard::query_parameters::{AttachContainerOptionsBuilder, CreateContainerOptionsBuilder};
use tokio::io::AsyncWriteExt;
use tonic::{Request, Response, Status};

use super::proto::common::ServerRequest;
use super::proto::server_power::*;
use crate::db::restart_policy;
use crate::server_util::{check_permission, log, resolve_server, resolve_server_type};
use crate::server_watch::watch_server;
use crate::{State, db};

#[tonic::async_trait]
impl server_power_server::ServerPower for State {
    async fn start(&self, request: Request<ServerRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let mut server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "power").await?;

        let (docker, db) = {
            let app = self.lock().await;
            (app.docker.clone(), app.db.clone())
        };

        let server_type = resolve_server_type(&self, &server).await?;

        if server.needs_recreate
            && let Some(container_id) = &server.container_id
        {
            docker
                .remove_container(&container_id, None)
                .await
                .or_else(|err| {
                    Err(Status::internal(format!(
                        "Failed to remove container: {err}"
                    )))
                })?;
            sqlx::query!(
                "UPDATE servers SET container_id = NULL, needs_recreate = false WHERE id = $1",
                server.id
            )
            .execute(&db)
            .await
            .or_else(|err| {
                Err(Status::internal(format!(
                    "Failed to update server data: {err}"
                )))
            })?;
            server.container_id = None;
            server.needs_recreate = false;
        }

        let container_id = match server.container_id {
            Some(container_id) => container_id,
            None => {
                let mut env = vec![];
                for (key, value) in server.options.iter() {
                    env.push(format!("{}={}", key.to_uppercase(), value));
                }
                env.push(format!("SERVER_RAM={}", server.ram_limit));

                let mut start_command = vec![];
                for part in &server_type.manifest.start_command {
                    let mut part = part.clone();
                    for (key, value) in server.options.iter() {
                        part = part
                            .replace("${SERVER_RAM}", &server.ram_limit.to_string())
                            .replace(&format!("${{{}}}", key), &value);
                    }
                    start_command.push(part);
                }
                println!("{start_command:?}");

                // TODO: Server level config for tcp/udp/mapping per port
                let mut exposed_ports = vec![];
                let mut port_bindings = HashMap::new();
                for port in &server.ports {
                    exposed_ports.push(format!("{port}/tcp"));
                    exposed_ports.push(format!("{port}/udp"));
                    let binding = PortBinding {
                        host_port: Some(port.to_string()),
                        ..Default::default()
                    };
                    port_bindings.insert(format!("{port}/tcp"), Some(vec![binding.clone()]));
                    port_bindings.insert(format!("{port}/udp"), Some(vec![binding]));
                }

                let image = match &server_type.manifest.image {
                    Some(image) => image.clone(),
                    None => server
                        .options
                        .0
                        .get("image")
                        .ok_or(Status::internal("Failed to find image to use"))?
                        .to_string(),
                };

                let retry_count =
                    if server.restart_policy == db::restart_policy::RestartPolicy::OnFailure {
                        Some(server.restart_retry_count as i64)
                    } else {
                        None
                    };

                // TODO: env for init path and other path handling here
                let root_dir = std::env::var("SERVERS_DIRECTORY").unwrap();
                let root = Path::new(&root_dir).parent().unwrap();
                let server_dir = root.join("servers").join(&server.id.to_string());
                println!("{server_dir:?}");
                if !server_dir.exists() {
                    fs::create_dir_all(&server_dir).unwrap();
                }

                let container = docker
                    .create_container(
                        Some(
                            CreateContainerOptionsBuilder::new()
                                .name(&server.id.to_string())
                                .build(),
                        ),
                        ContainerCreateBody {
                            attach_stdin: Some(true),
                            attach_stdout: Some(true),
                            attach_stderr: Some(true),
                            entrypoint: Some(vec!["/init/entrypoint.sh".to_string()]),
                            exposed_ports: Some(exposed_ports),
                            tty: Some(false),
                            open_stdin: Some(true),
                            stdin_once: Some(false),
                            env: Some(env),
                            cmd: Some(start_command),
                            image: Some(image),
                            working_dir: Some("/server".to_string()),
                            host_config: Some(HostConfig {
                                binds: Some(vec![
                                    format!("{}:/server", server_dir.to_string_lossy()),
                                    format!("{}/init/:/init:ro", root.to_string_lossy()),
                                ]),
                                port_bindings: Some(port_bindings),
                                memory: Some(server.ram_limit as i64 * 1024 * 1024),
                                nano_cpus: Some((1_000_000_000.0 * server.cpu_limit) as i64),
                                restart_policy: Some(RestartPolicy {
                                    name: match server.restart_policy {
                                        restart_policy::RestartPolicy::No => {
                                            Some(RestartPolicyNameEnum::NO)
                                        }
                                        restart_policy::RestartPolicy::UnlessStopped => {
                                            Some(RestartPolicyNameEnum::UNLESS_STOPPED)
                                        }
                                        restart_policy::RestartPolicy::OnFailure => {
                                            Some(RestartPolicyNameEnum::ON_FAILURE)
                                        }
                                        restart_policy::RestartPolicy::Always => {
                                            Some(RestartPolicyNameEnum::ALWAYS)
                                        }
                                    },
                                    maximum_retry_count: retry_count,
                                }),
                                ..Default::default()
                            }),
                            ..Default::default()
                        },
                    )
                    .await
                    .or_else(|err| {
                        Err(Status::internal(format!(
                            "Failed to create container: {err}"
                        )))
                    })?;

                sqlx::query!(
                    "UPDATE servers SET container_id = $1 WHERE id = $2",
                    container.id,
                    server.id
                )
                .execute(&db)
                .await
                .or(Err(Status::internal("Failed to update container id")))?;

                container.id
            }
        };

        docker
            .start_container(&container_id, None)
            .await
            .or_else(|err| Err(Status::internal(format!("Failed to start server: {err}"))))?;

        let docker = docker.clone();
        let server_type = server_type.clone();
        let container = container_id.clone();
        let db = {
            let app = self.lock().await;
            app.db.clone()
        };
        // TODO Error handling

        server_type
            .run_install(
                &db,
                docker,
                &server.id.to_string(),
                &container,
                server.options,
            )
            .await
            .or_else(|err| Err(Status::internal(format!("Install script failed: {err:?}"))))?;

        watch_server(&self, container_id.clone(), server.id.clone()).await;

        log(&self, server.id, &req.user_id, "Start server".into(), true).await?;

        // TODO: Send log events
        Ok(Response::new(()))
    }

    async fn restart(&self, request: Request<ServerRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "power").await?;

        let docker = {
            let app = self.lock().await;
            app.docker.clone()
        };

        let container_id = server
            .container_id
            .ok_or(Status::invalid_argument("Server not installed"))?;

        // TODO: Send stop command first and then restart?
        docker
            .restart_container(&container_id, None)
            .await
            .or_else(|err| Err(Status::internal(format!("Failed to restart server: {err}"))))?;

        log(
            &self,
            server.id,
            &req.user_id,
            "Restart server".into(),
            true,
        )
        .await?;

        Ok(Response::new(()))
    }

    async fn stop(&self, request: Request<ServerRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "power").await?;

        let docker = {
            let app = self.lock().await;
            app.docker.clone()
        };

        let server_type = resolve_server_type(&self, &server).await?;
        let container_id = server
            .container_id
            .ok_or(Status::invalid_argument("Server not installed"))?;

        // TODO: Reusable attached stdin
        let AttachContainerResults {
            mut input,
            output: _,
        } = docker
            .attach_container(
                &container_id,
                Some(AttachContainerOptionsBuilder::new().stdin(true).build()),
            )
            .await
            .or(Err(Status::internal("Failed to attach to container")))?;
        input
            .write_all(&server_type.manifest.stop_command.as_bytes())
            .await
            .or_else(|err| {
                Err(Status::internal(format!(
                    "Failed to write command to container: {err}"
                )))
            })?;

        // TODO: Wait before stopping container?
        docker
            .stop_container(&container_id, None)
            .await
            .or_else(|err| Err(Status::internal(format!("Failed to stop server: {err}"))))?;

        log(&self, server.id, &req.user_id, "Stop server".into(), true).await?;

        Ok(Response::new(()))
    }

    async fn kill(&self, request: Request<ServerRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "power").await?;

        let docker = {
            let app = self.lock().await;
            app.docker.clone()
        };

        let container_id = server
            .container_id
            .ok_or(Status::invalid_argument("Server not installed"))?;

        docker
            .kill_container(&container_id, None)
            .await
            .or_else(|err| Err(Status::internal(format!("Failed to kill server: {err}"))))?;

        log(&self, server.id, &req.user_id, "Kill server".into(), true).await?;

        Ok(Response::new(()))
    }
}
