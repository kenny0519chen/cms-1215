/** What login returns, and what is kept in session storage. */
export interface UserProfile {
  userId: string;
  userName: string;
  accessToken: string;
}

/** What the profile update returns: the saved identity, without a token. */
export interface ProfileResponse {
  userId: string;
  userName: string;
}

export interface LoginRequest {
  userId: string;
  password: string;
}
