#[derive(Clone, Debug, PartialEq, Eq, sqlx::Type)]
#[sqlx(type_name = "restart_policy", rename_all = "kebab-case")]
pub enum RestartPolicy {
    No,
    OnFailure,
    UnlessStopped,
    Always,
}
