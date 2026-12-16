/** What login returns, and what is kept in session storage. */
export interface UserProfile {
  userId: string;
  userName: string;
  accessToken: string;
}

export interface LoginRequest {
  userId: string;
  password: string;
}
