#[derive(Clone, Debug, PartialEq)]
pub struct Permission {
    pub id: String,
    pub name: String,
    pub description: String,
    pub server_type: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct AssignedPermission {
    pub server_id: uuid::Uuid,
    pub user_id: uuid::Uuid,
    pub permission_id: String,
}
