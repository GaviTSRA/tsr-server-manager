pub mod auth;
pub mod node;
pub mod server;
pub mod server_limits;
pub mod server_logs;
pub mod server_network;
pub mod server_power;
pub mod server_startup;
pub mod server_users;

pub mod proto {
    use std::time::SystemTime;

    use bollard::plugin::{ContainerInspectResponse, ContainerStateStatusEnum};

    pub mod common {
        tonic::include_proto!("common");
    }

    use common::ContainerStatus;

    use crate::{
        db::{self, logs::Log, statistic::Statistic},
        grpc::proto::{
            server::{InstallStep, InstallStepStatus, InstallStepType, StatsResponse},
            server_logs::LogEntry,
            server_users::Permission,
        },
    };

    impl From<ContainerStateStatusEnum> for ContainerStatus {
        fn from(status: ContainerStateStatusEnum) -> ContainerStatus {
            match status {
                ContainerStateStatusEnum::EMPTY => ContainerStatus::Unspecified,
                ContainerStateStatusEnum::CREATED => ContainerStatus::Created,
                ContainerStateStatusEnum::RUNNING => ContainerStatus::Running,
                ContainerStateStatusEnum::PAUSED => ContainerStatus::Paused,
                ContainerStateStatusEnum::RESTARTING => ContainerStatus::Restarting,
                ContainerStateStatusEnum::REMOVING => ContainerStatus::Removing,
                ContainerStateStatusEnum::EXITED => ContainerStatus::Exited,
                ContainerStateStatusEnum::DEAD => ContainerStatus::Dead,
                ContainerStateStatusEnum::STOPPING => ContainerStatus::Stopping,
            }
        }
    }
    impl From<Option<ContainerInspectResponse>> for ContainerStatus {
        fn from(inspect: Option<ContainerInspectResponse>) -> ContainerStatus {
            if let Some(inspect) = inspect
                && let Some(state) = inspect.state
                && let Some(status) = state.status
            {
                ContainerStatus::from(status)
            } else {
                ContainerStatus::Unspecified
            }
        }
    }

    pub mod auth {
        tonic::include_proto!("auth");
    }
    pub mod node {
        tonic::include_proto!("node");
    }
    pub mod server {
        tonic::include_proto!("server");
    }
    pub mod server_power {
        tonic::include_proto!("server_power");
    }
    pub mod server_limits {
        tonic::include_proto!("server_limits");
    }
    pub mod server_startup {
        tonic::include_proto!("server_startup");
    }
    pub mod server_network {
        tonic::include_proto!("server_network");
    }
    pub mod server_logs {
        tonic::include_proto!("server_logs");
    }

    pub mod server_users {
        tonic::include_proto!("server_users");
    }

    impl From<Statistic> for StatsResponse {
        fn from(value: Statistic) -> Self {
            StatsResponse {
                server_id: value.server_id.to_string(),
                timestamp: Some(SystemTime::from(value.timestamp).into()),
                cpu: value.cpu,
                ram: value.ram,
                network_in: value.network_in,
                network_out: value.network_out,
            }
        }
    }

    impl From<&Log> for LogEntry {
        fn from(value: &Log) -> Self {
            LogEntry {
                server_id: value.server_id.to_string(),
                timestamp: Some(SystemTime::from(value.timestamp).into()),
                user_id: value.user_id.to_string(),
                log: value.log.clone(),
                success: value.success,
            }
        }
    }

    impl From<&crate::db::server::InstallStep> for InstallStep {
        fn from(value: &crate::db::server::InstallStep) -> Self {
            InstallStep {
                id: value.id.clone(),
                status: match value.status {
                    db::server::InstallStepStatus::Active => InstallStepStatus::Active,
                    db::server::InstallStepStatus::Waiting => InstallStepStatus::Waiting,
                    db::server::InstallStepStatus::Skipped => InstallStepStatus::Skipped,
                    db::server::InstallStepStatus::Complete => InstallStepStatus::Complete,
                }
                .into(),
                text: value.text.clone(),
                r#type: match value.r#type {
                    db::server::InstallStepType::Basic => InstallStepType::Basic,
                    db::server::InstallStepType::Progress => InstallStepType::Progress,
                }
                .into(),
                logs: value.logs.clone(),
                progress: value.progress,
            }
        }
    }

    impl From<db::permission::Permission> for Permission {
        fn from(value: db::permission::Permission) -> Self {
            Permission {
                id: value.id,
                name: value.name,
                description: value.description,
                server_type: value.server_type,
            }
        }
    }
}
