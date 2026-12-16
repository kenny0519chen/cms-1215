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

/** Plain-text passwords for the change-password call only; they are never stored and no hash is involved. */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}
