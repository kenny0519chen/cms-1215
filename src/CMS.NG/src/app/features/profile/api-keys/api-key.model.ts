export interface ApiKey {
  pkid: number;
  name: string;
  createdTime: string;
  lastUsedTime: string | null;
  revokedTime: string | null;
}

/** The only time a key's text is returned. */
export interface CreatedApiKey {
  pkid: number;
  name: string;
  key: string;
}
