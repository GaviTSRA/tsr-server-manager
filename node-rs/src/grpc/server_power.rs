use std::collections::HashMap;
use std::fs;
use std::path::Path;

use bollard::container::AttachContainerResults;
use bollard::plugin::{
    ContainerCreateBody, HostConfig, PortBinding, RestartPolicy, RestartPolicyNameEnum,
};
use bollard::query_parameters::{
    AttachContainerOptionsBuilder, CreateContainerOptionsBuilder, StatsOptionsBuilder,
};
use rhai::Scope;
use tokio::io::AsyncWriteExt;
use tokio_stream::StreamExt;
use tonic::{Request, Response, Status};

use super::proto::common::ServerRequest;
use super::proto::server_power::*;
use crate::db::restart_policy;
use crate::{App, db};

#[tonic::async_trait]
impl server_power_server::ServerPower for App {
    async fn start(&self, request: Request<ServerRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = self.resolve_server(&req.server_id).await?;
        let server_type = self.resolve_server_type(&server)?;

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

                let container = self
                    .docker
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
                .execute(&self.db)
                .await
                .or(Err(Status::internal("Failed to update container id")))?;

                container.id
            }
        };

        self.docker
            .start_container(&container_id, None)
            .await
            .or_else(|err| Err(Status::internal(format!("Failed to start server: {err}"))))?;

        let docker = self.docker.clone();
        let server_type = server_type.clone();
        let container = container_id.clone();
        tokio::task::spawn_blocking(move || -> Result<(), Status> {
            let mut scope = Scope::new();
            for (key, value) in server.options.iter() {
                scope.push_constant(key.to_uppercase().clone(), value.clone());
            }
            server_type
                .run_install(docker, &server.id.to_string(), &container, scope)
                .or_else(|err| Err(Status::internal(format!("Install script failed: {err:?}"))))?;

            Ok(())
        })
        .await
        .unwrap()?;

        // TODO: Double spawning
        let docker = self.docker.clone();
        let container_id = container_id.clone();
        let server_id = server.id.clone();
        let db = self.db.clone();
        tokio::task::spawn(async move {
            let mut stream = docker.stats(
                &container_id,
                Some(StatsOptionsBuilder::default().stream(true).build()),
            );
            let mut last_network_in = -1;
            let mut last_network_out = -1;

            while let Some(Ok(stats)) = stream.next().await {
                if 
                    let Some(cpu_stats) = stats.cpu_stats && 
                    let Some(cpu_usage) = cpu_stats.cpu_usage && 
                    let Some(cpu_total) = cpu_usage.total_usage && 
                    let Some(precpu_stats) = stats.precpu_stats &&
                    let Some(precpu_usage) = precpu_stats.cpu_usage &&
                    let Some(precpu_total) = precpu_usage.total_usage &&
                    let Some(system_total) = cpu_stats.system_cpu_usage && 
                    let Some(presystem_total) = precpu_stats.system_cpu_usage &&
                    let Some(online_cpus) = cpu_stats.online_cpus &&
                    let Some(memory_stats) = stats.memory_stats && 
                    let Some(memory_usage) = memory_stats.usage &&
                    let Some(memory_stats) = memory_stats.stats &&
                    let Some(networks) = stats.networks {
                        let cpu_delta = cpu_total.saturating_sub(precpu_total) as f64;
                        let system_delta = system_total.saturating_sub(presystem_total) as f64;
                        let cpu = (cpu_delta / system_delta) * online_cpus as f64 * 100.0;

                        let memory_cache = memory_stats.get("inactive_file").or_else(|| memory_stats.get("total_inactive_file")).unwrap();
                        let memory_used = memory_usage.saturating_sub(*memory_cache) as i64;

                        let network = networks.get("eth0").unwrap();
                        let network_in = network.rx_bytes.unwrap() as i64;
                        let network_out = network.tx_bytes.unwrap() as i64;
                        let net_in = if last_network_in == -1 {
                            0
                        } else {
                            (network_in - last_network_in).max(0)
                        };
                        let net_out = if last_network_out == -1 {
                            0
                        } else {
                            (network_out - last_network_out).max(0)
                        };
                        last_network_in = network_in;
                        last_network_out = network_out;

                        sqlx::query!(
                            "
                            INSERT INTO statistics (server_id, timestamp, cpu, ram, network_in, network_out) 
                            VALUES ($1, $2, $3, $4, $5, $6)
                            ",
                            server_id, 
                            chrono::Utc::now(),
                            cpu as f32,
                            memory_used,
                            net_in,
                            net_out
                        ).execute(&db).await.unwrap();
                }
            }
        });

        // TODO: Send log events
        Ok(Response::new(()))
    }

    async fn restart(&self, request: Request<ServerRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = self.resolve_server(&req.server_id).await?;
        let container_id = server
            .container_id
            .ok_or(Status::invalid_argument("Server not installed"))?;

        // TODO: Send stop command first and then restart?
        self.docker
            .restart_container(&container_id, None)
            .await
            .or_else(|err| Err(Status::internal(format!("Failed to restart server: {err}"))))?;

        Ok(Response::new(()))
    }

    async fn stop(&self, request: Request<ServerRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = self.resolve_server(&req.server_id).await?;
        let server_type = self.resolve_server_type(&server)?;
        let container_id = server
            .container_id
            .ok_or(Status::invalid_argument("Server not installed"))?;

        // TODO: Reusable attached stdin
        let AttachContainerResults {
            mut input,
            output: _,
        } = self
            .docker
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
        self.docker
            .stop_container(&container_id, None)
            .await
            .or_else(|err| Err(Status::internal(format!("Failed to stop server: {err}"))))?;

        Ok(Response::new(()))
    }

    async fn kill(&self, request: Request<ServerRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = self.resolve_server(&req.server_id).await?;
        let container_id = server
            .container_id
            .ok_or(Status::invalid_argument("Server not installed"))?;

        self.docker
            .kill_container(&container_id, None)
            .await
            .or_else(|err| Err(Status::internal(format!("Failed to kill server: {err}"))))?;

        Ok(Response::new(()))
    }
}
