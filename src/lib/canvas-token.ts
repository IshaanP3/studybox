import * as SecureStore from 'expo-secure-store';

// The token can read your Canvas account, so it lives in the iPhone Keychain (encrypted),
// never in AsyncStorage, the code, or git.
const TOKEN_KEY = 'canvasAccessToken';

export async function loadCanvasToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function saveCanvasToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token.trim());
}

export async function removeCanvasToken(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
