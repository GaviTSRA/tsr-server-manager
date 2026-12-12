use sqlx::query_as;
use tonic::Status;

use crate::{State, db::server::Server, server_types::ServerType};

pub async fn resolve_server(state: &State, server_id: &str) -> Result<Server, Status> {
    let db = {
        let app = state.lock().await;
        app.db.clone()
    };

    let server = query_as!(
        Server,
        "SELECT * FROM servers WHERE id = $1",
        uuid::Uuid::parse_str(server_id).or(Err(Status::invalid_argument("Malformed uuid")))?
    )
    .fetch_one(&db)
    .await
    .or(Err(Status::not_found("Failed to requests server")))?;

    Ok(server)
}

pub async fn resolve_server_type(state: &State, server: &Server) -> Result<ServerType, Status> {
    let app = state.lock().await;

    match app
        .server_types
        .iter()
        .find(|server_type| server_type.manifest.id == server.server_type)
    {
        Some(server_type) => Ok(server_type.clone()),
        None => Err(Status::internal("Failed to find server type")),
    }
}
