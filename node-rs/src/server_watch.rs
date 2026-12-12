use std::sync::Arc;

use bollard::{plugin::ContainerStateStatusEnum, query_parameters::StatsOptionsBuilder};
use uuid::Uuid;
use tokio_stream::StreamExt;

use crate::{State, db::server::Server};


pub async fn watch_server(state: &State, container_id: String, server_id: Uuid) {
    let (docker, db, task) = {
        let app = state.lock().await;
        (app.docker.clone(), app.db.clone(), app.watch_tasks.get(&container_id).cloned())
    };

    if let Some(task) = task {
        task.abort();
        {
            let mut app = state.lock().await;
            app.watch_tasks.remove(&container_id);
        }
    }

    let container = container_id.clone();
    let task = tokio::task::spawn(async move {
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

    let mut app = state.lock().await;
    app.watch_tasks.insert(container, Arc::new(task));
}

pub async fn resume_watch_tasks(state: &State) {
    let (docker, db) = {
        let app = state.lock().await;
        (app.docker.clone(), app.db.clone())
    };
    let servers = sqlx::query_as!(Server, "SELECT * FROM servers")
        .fetch_all(&db)
        .await
        .unwrap();
    for server in servers {
        if let Some(container_id) = &server.container_id {
            let inspect = docker.inspect_container(container_id, None).await.unwrap();
            if inspect.state.unwrap().status.unwrap() == ContainerStateStatusEnum::RUNNING {
                watch_server(&state, container_id.to_owned(), server.id).await;
            }
        }
    }
}