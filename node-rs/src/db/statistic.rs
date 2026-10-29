use chrono::Utc;

#[derive(Clone, Debug, PartialEq)]
pub struct Statistic {
    pub server_id: uuid::Uuid,
    pub timestamp: chrono::DateTime<Utc>,
    pub cpu: f32,
    pub ram: i64,
    pub network_in: i64,
    pub network_out: i64,
}
