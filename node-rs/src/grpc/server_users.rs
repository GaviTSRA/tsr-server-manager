use std::collections::HashMap;

use sqlx::{query, query_as};
use tonic::{Request, Response, Status};
use uuid::Uuid;

use super::proto::common::ServerRequest;
use crate::{
    State,
    db::permission::{AssignedPermission, Permission},
    grpc::proto::server_users::{
        AddUserRequest, PermissionsReadResponse, PermissionsResponse, PermissionsWriteRequest,
        RemoveUserRequest, UserPermissions, server_users_server,
    },
    server_util::{check_permission, log, resolve_server},
};

#[tonic::async_trait]
impl server_users_server::ServerUsers for State {
    async fn permissions(
        &self,
        _: Request<ServerRequest>,
    ) -> Result<Response<PermissionsResponse>, Status> {
        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        let permissions = query_as!(Permission, "SELECT * FROM permissions")
            .fetch_all(&db)
            .await
            .unwrap();

        Ok(Response::new(PermissionsResponse {
            permissions: permissions
                .iter()
                .map(|permission| permission.clone().into())
                .collect(),
        }))
    }

    async fn read(
        &self,
        request: Request<ServerRequest>,
    ) -> Result<Response<PermissionsReadResponse>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "users.read").await?;

        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        let values = query_as!(
            AssignedPermission,
            "SELECT * FROM assignedpermissions WHERE server_id = $1 OR user_id = $2",
            Uuid::parse_str(&req.server_id).unwrap(),
            server.owner_id
        )
        .fetch_all(&db)
        .await
        .unwrap();

        let mut result = HashMap::new();
        for value in values {
            let user_id = value.user_id.to_string();
            if !result.contains_key(&user_id) {
                result.insert(
                    user_id.clone(),
                    UserPermissions {
                        id: user_id.clone(),
                        permissions: vec![],
                        owner: server.owner_id == value.user_id,
                        self_: req.user_id == user_id,
                    },
                );
            }
            let current = result.get_mut(&user_id).unwrap();
            current.permissions.push(value.permission_id);
        }

        Ok(Response::new(PermissionsReadResponse { users: result }))
    }

    async fn write(
        &self,
        request: Request<PermissionsWriteRequest>,
    ) -> Result<Response<()>, Status> {
        // TODO Transaction?
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "users.write").await?;

        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        let mut permissions_to_add = vec![];
        let mut permissions_to_remove = vec![];

        for permission in &req.add_permissions {
            if req.user_id != server.owner_id.to_string() {
                check_permission(&self, &server.id, &req.user_id, &permission).await?
            }
            permissions_to_add.push(permission);
        }

        for permission in &req.remove_permissions {
            if req.user_id != server.owner_id.to_string() {
                check_permission(&self, &server.id, &req.user_id, &permission).await?
            }
            permissions_to_remove.push(permission);
        }

        for permission in permissions_to_add {
            query!(
                "INSERT INTO assignedpermissions (server_id, user_id, permission_id) VALUES ($1, $2, $3)",
                server.id,
                Uuid::parse_str(&req.edit_user_id).unwrap(),
                permission
            ).execute(&db).await.unwrap();
        }

        for permission in permissions_to_remove {
            query!(
                "DELETE FROM assignedpermissions WHERE server_id = $1 AND user_id = $2 AND permission_id = $3",
                server.id,
                Uuid::parse_str(&req.edit_user_id).unwrap(),
                permission
            ).execute(&db).await.unwrap();
        }

        log(
            &self,
            server.id,
            &req.user_id,
            format!(
                "Update permissions for '{:?}': Add '{:?}', Remove '{:?}'",
                req.edit_user_id,
                req.add_permissions.join(","),
                req.remove_permissions.join(",")
            ),
            true,
        )
        .await?;

        Ok(Response::new(()))
    }

    async fn add_user(&self, request: Request<AddUserRequest>) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "users.write").await?;

        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        query!("INSERT INTO assignedpermissions (server_id, user_id, permission_id) VALUES ($1, $2, $3)", server.id, Uuid::parse_str(&req.new_user_id).unwrap(), "server").execute(&db).await.unwrap();

        log(
            &self,
            server.id,
            &req.user_id,
            format!("Add user to server: {:?}", req.new_user_id),
            true,
        )
        .await?;

        Ok(Response::new(()))
    }

    async fn remove_user(
        &self,
        request: Request<RemoveUserRequest>,
    ) -> Result<Response<()>, Status> {
        let req = request.into_inner();
        let server = resolve_server(&self, &req.server_id).await?;
        check_permission(&self, &server.id, &req.user_id, "users.write").await?;

        let db = {
            let app = self.lock().await;
            app.db.clone()
        };

        query!(
            "DELETE FROM assignedpermissions WHERE server_id = $1 AND user_id = $2",
            server.id,
            Uuid::parse_str(&req.remove_user_id).unwrap(),
        )
        .execute(&db)
        .await
        .unwrap();

        log(
            &self,
            server.id,
            &req.user_id,
            format!("Remove user from server: {:?}", req.remove_user_id),
            true,
        )
        .await?;

        Ok(Response::new(()))
    }
}
