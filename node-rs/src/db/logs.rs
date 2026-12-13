use chrono::Utc;

#[derive(Clone, Debug, PartialEq)]
pub struct Log {
    pub server_id: uuid::Uuid,
    pub timestamp: chrono::DateTime<Utc>,
    pub user_id: uuid::Uuid,
    pub log: String,
    pub success: bool,
}
