import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

let LocalAuthentication: any = null;
if (Platform.OS !== "web") {
  try {
    LocalAuthentication = require("expo-local-authentication");
  } catch {
    // Not available on web
  }
}

const BIOMETRIC_ENABLED_KEY = "previc_biometric_enabled";
const BIOMETRIC_CREDENTIALS_KEY = "previc_biometric_credentials";

export interface BiometricType {
  available: boolean;
  type: number | null;
  typeLabel: string;
  hasHardware: boolean;
  isEnrolled: boolean;
}

/**
 * Check if biometric authentication is available on the device
 */
export async function getBiometricStatus(): Promise<BiometricType> {
  const defaultStatus: BiometricType = {
    available: false,
    type: null,
    typeLabel: "None",
    hasHardware: false,
    isEnrolled: false,
  };

  if (Platform.OS === "web" || !LocalAuthentication) return defaultStatus;

  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) return { ...defaultStatus, hasHardware: false };

    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!isEnrolled) return { ...defaultStatus, hasHardware, isEnrolled: false };

    const supportedTypes = await LocalAuthentication.supportedAuthenticationTypesAsync();
    if (supportedTypes.length === 0) return { ...defaultStatus, hasHardware, isEnrolled };

    const primaryType = supportedTypes[0];
    let typeLabel = "Biometric";
    if (primaryType === LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) {
      typeLabel = Platform.OS === "ios" ? "Face ID" : "Face Recognition";
    } else if (primaryType === LocalAuthentication.AuthenticationType.FINGERPRINT) {
      typeLabel = Platform.OS === "ios" ? "Touch ID" : "Fingerprint";
    }

    return {
      available: true,
      type: primaryType,
      typeLabel,
      hasHardware,
      isEnrolled,
    };
  } catch (error) {
    console.error("Biometric check failed:", error);
    return defaultStatus;
  }
}

/**
 * Authenticate the user using biometrics
 */
export async function authenticateWithBiometrics(
  promptMessage?: string
): Promise<{ success: boolean; error?: string }> {
  if (Platform.OS === "web" || !LocalAuthentication) {
    return { success: false, error: "Biometric authentication is not available on web" };
  }

  try {
    const biometricStatus = await getBiometricStatus();

    if (!biometricStatus.available) {
      return {
        success: false,
        error: "Biometric authentication is not available on this device",
      };
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: promptMessage || "Authenticate to continue",
      cancelLabel: "Cancel",
      disableDeviceFallback: false,
      fallbackLabel: "Use Passcode",
    });

    if (result.success) {
      return { success: true };
    }

    return {
      success: false,
      error: result.error === "user_cancel" ? "Authentication cancelled" : "Authentication failed",
    };
  } catch (error: any) {
    return {
      success: false,
      error: error.message || "Biometric authentication error",
    };
  }
}

/**
 * Check if biometric login is enabled in settings
 */
export async function isBiometricEnabled(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    const value = await SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY);
    return value === "true";
  } catch {
    return false;
  }
}

/**
 * Enable or disable biometric login
 */
export async function setBiometricEnabled(enabled: boolean): Promise<void> {
  if (Platform.OS === "web") return;
  await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, enabled ? "true" : "false");
}

/**
 * Save credentials securely for biometric login.
 * Uses expo-secure-store which maps to iOS Keychain / Android EncryptedSharedPreferences.
 */
export async function saveBiometricCredentials(
  email: string,
  password: string
): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const credentials = JSON.stringify({ email, password });
    await SecureStore.setItemAsync(BIOMETRIC_CREDENTIALS_KEY, credentials);
  } catch (error) {
    console.error("Failed to save biometric credentials:", error);
  }
}

/**
 * Get saved credentials for biometric login
 */
export async function getBiometricCredentials(): Promise<{
  email: string;
  password: string;
} | null> {
  if (Platform.OS === "web") return null;
  try {
    const value = await SecureStore.getItemAsync(BIOMETRIC_CREDENTIALS_KEY);
    if (!value) return null;
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/**
 * Clear saved biometric credentials
 */
export async function clearBiometricCredentials(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await SecureStore.deleteItemAsync(BIOMETRIC_CREDENTIALS_KEY);
    await SecureStore.deleteItemAsync(BIOMETRIC_ENABLED_KEY);
  } catch (error) {
    console.error("Failed to clear biometric credentials:", error);
  }
}
