use sqlx::{Pool, Postgres, query, query_as};
use uuid::Uuid;

use crate::db::permission::{AssignedPermission, Permission};

pub async fn register_permissions(db: &Pool<Postgres>, permissions: Vec<Permission>) {
    for permission in permissions {
        query!(
            "INSERT INTO permissions (id, name, description, server_type) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
            permission.id,
            permission.name,
            permission.description,
            permission.server_type
        )
        .execute(db)
        .await
        .unwrap();
    }
}

pub async fn user_has_permission(
    db: &Pool<Postgres>,
    permission: &str,
    server_id: &Uuid,
    user_id: &Uuid,
) -> bool {
    let owner = query!("SELECT owner_id FROM servers WHERE id = $1", server_id)
        .fetch_one(db)
        .await
        .unwrap();

    if user_id == &owner.owner_id {
        return true;
    }

    let entry = query_as!(
        AssignedPermission,
        "SELECT * FROM assignedPermissions WHERE permission_id = $1 AND server_id = $2 AND user_id = $3",
        permission,
        server_id,
        user_id
    )
    .fetch_optional(db)
    .await
    .unwrap();

    entry.is_some()
}

pub async fn register_default_permissions(db: &Pool<Postgres>) {
    let permissions = vec![
        ("server", "Server Access", "Grants access to the server"),
        (
            "status",
            "Status",
            "Allows viewing the servers resource status",
        ),
        ("power", "Power", "Allows changing the servers power state"),
        ("console.read", "View Console", "Allows reading the console"),
        (
            "console.write",
            "Run Console Command",
            "Allows running commands in the console",
        ),
        ("files.read", "View files", "Allows reading files"),
        ("files.rename", "Rename files", "Allows renaming files"),
        ("files.edit", "Edit files", "Allows editing files"),
        ("files.delete", "Delete files", "Allow deleting files"),
        (
            "network.read",
            "View Network Config",
            "Allows viewing the network configuration",
        ),
        (
            "network.write",
            "Update Network Config",
            "Allows updating the network configuration",
        ),
        (
            "startup.read",
            "View Startup Config",
            "Allows reading the startup configuration",
        ),
        (
            "startup.write",
            "Update Startup Config",
            "Allows updating the startup configuration",
        ),
        (
            "limits.read",
            "View Limits",
            "Allows reading the limit configuration",
        ),
        (
            "limits.write",
            "Update Limits",
            "Allows updating the limit configuration",
        ),
        (
            "users.read",
            "View Users",
            "Allows viewing user permissions",
        ),
        (
            "users.write",
            "Update Users",
            "Allows adding or removing users and changing their permissions",
        ),
        ("logs.read", "View Logs", "Allows viewing the logs"),
    ];

    let permissions = permissions
        .into_iter()
        .map(|permission| Permission {
            id: permission.0.to_owned(),
            name: permission.1.to_owned(),
            description: permission.2.to_owned(),
            server_type: None,
        })
        .collect();

    register_permissions(db, permissions).await;
}
