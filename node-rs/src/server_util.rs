use chrono::Utc;
use sqlx::{query, query_as};
use tonic::Status;
use uuid::Uuid;

use crate::{
    State, db::server::Server, permissions::user_has_permission, server_types::ServerType,
};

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
    .or(Err(Status::not_found("Failed to request server")))?;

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

pub async fn log(
    state: &State,
    server_id: Uuid,
    user_id: &str,
    log: String,
    success: bool,
) -> Result<(), Status> {
    let db = {
        let app = state.lock().await;
        app.db.clone()
    };

    query!(
        "INSERT INTO logs (server_id, timestamp, user_id, log, success) VALUES ($1, $2, $3, $4, $5)", 
        server_id, Utc::now(),
        Uuid::parse_str(user_id).unwrap(),
        log,
        success
    ).execute(&db).await.or(Err(Status::internal("Failed to update logs")))?;

    Ok(())
}

pub async fn check_permission(
    state: &State,
    server_id: &Uuid,
    user_id: &str,
    permission: &str,
) -> Result<(), Status> {
    let db = {
        let app = state.lock().await;
        app.db.clone()
    };

    if user_has_permission(
        &db,
        permission,
        server_id,
        &Uuid::parse_str(user_id).unwrap(),
    )
    .await
    {
        Ok(())
    } else {
        Err(Status::permission_denied(format!(
            "Missing permissions '{permission}'"
        )))
    }
}
