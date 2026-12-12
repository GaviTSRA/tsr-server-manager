use tonic::{Request, Response, Status};

use super::proto::auth::*;
use crate::State;
use crate::middleware::auth::create_token;

#[tonic::async_trait]
impl auth_server::Auth for State {
    async fn authenticate(
        &self,
        request: Request<AuthenticateRequest>,
    ) -> Result<Response<AuthenticateResponse>, Status> {
        let req = request.into_inner();
        let password = {
            let app = self.lock().await;
            app.password.clone()
        };
        if &req.password != &password {
            return Err(Status::unauthenticated("NODE_UNAUTHORIZED"));
        }
        let token =
            create_token(&password).map_err(|_| Status::internal("Failed to create token"))?;
        Ok(tonic::Response::new(AuthenticateResponse { token }))
    }
}
