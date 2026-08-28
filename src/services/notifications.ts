import { Platform } from "react-native";

let Notifications: any = null;
let Device: any = null;
if (Platform.OS !== "web") {
  try {
    Notifications = require("expo-notifications");
    Device = require("expo-device");
  } catch {
    // Not available on web
  }
}
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";

const NOTIFICATION_SETTINGS_KEY = "@previc_notification_settings";
const PUSH_TOKEN_KEY = "@previc_push_token";

// ============================================================
// Notification Categories
// ============================================================
export const NOTIFICATION_CATEGORIES = {
  LOW_STOCK: "low-stock",
  SALE_APPROVED: "sale-approved",
  SALE_REJECTED: "sale-rejected",
  PENDING_SALE: "pending-sale",
} as const;

// ============================================================
// Notification Settings
// ============================================================
export interface NotificationSettings {
  lowStockEnabled: boolean;
  lowStockThreshold: number;
  saleApprovalsEnabled: boolean;
  soundEnabled: boolean;
}

const DEFAULT_SETTINGS: NotificationSettings = {
  lowStockEnabled: true,
  lowStockThreshold: 5,
  saleApprovalsEnabled: true,
  soundEnabled: true,
};

// ============================================================
// Setup & Permissions
// ============================================================

/**
 * Configure notification handler (how notifications appear when app is in foreground)
 */
export function configureNotificationHandler(): void {
  if (Platform.OS === "web" || !Notifications) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

/**
 * Request notification permissions and register for push notifications
 */
export async function registerForPushNotifications(): Promise<string | null> {
  if (Platform.OS === "web" || !Notifications || !Device) return null;

  try {
    // Physical devices only
    if (!Device.isDevice) {
      console.warn("Push notifications require a physical device");
      return null;
    }

    // Check existing permissions
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    // Request if not granted
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== "granted") {
      console.warn("Notification permission not granted");
      return null;
    }

    // Android needs a channel
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Default",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#0ea5e9",
      });

      await Notifications.setNotificationChannelAsync("low-stock", {
        name: "Low Stock Alerts",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#f59e0b",
      });

      await Notifications.setNotificationChannelAsync("sales", {
        name: "Sales Updates",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#22c55e",
      });
    }

    // Get push token (may fail if Firebase is not configured)
    let pushToken: string | null = null;
    try {
      const tokenData = await Notifications.getExpoPushTokenAsync();
      pushToken = tokenData.data;
    } catch (tokenError: any) {
      console.warn("Push token registration skipped:", tokenError?.message || tokenError);
      // Push notifications won't work, but local notifications still will
      return null;
    }

    // Store token locally
    if (pushToken) {
      await AsyncStorage.setItem(PUSH_TOKEN_KEY, pushToken);

      // Register with Supabase
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        await supabase.auth.updateUser({
          data: { push_token: pushToken },
        });
      }
    }

    return pushToken;
  } catch (error) {
    console.error("Failed to register for notifications:", error);
    return null;
  }
}

// ============================================================
// Notification Settings
// ============================================================

/**
 * Get notification settings
 */
export async function getNotificationSettings(): Promise<NotificationSettings> {
  try {
    const value = await AsyncStorage.getItem(NOTIFICATION_SETTINGS_KEY);
    if (!value) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(value) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/**
 * Save notification settings
 */
export async function saveNotificationSettings(
  settings: Partial<NotificationSettings>
): Promise<void> {
  try {
    const current = await getNotificationSettings();
    const updated = { ...current, ...settings };
    await AsyncStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(updated));
  } catch (error) {
    console.error("Failed to save notification settings:", error);
  }
}

// ============================================================
// Send Local Notifications
// ============================================================

/**
 * Send a low stock alert notification
 */
export async function sendLowStockAlert(
  itemName: string,
  quantity: number,
  shopName: string
): Promise<void> {
  if (Platform.OS === "web" || !Notifications) return;
  const settings = await getNotificationSettings();
  if (!settings.lowStockEnabled) return;
  if (quantity > settings.lowStockThreshold) return;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: "⚠️ Low Stock Alert",
      body: `${itemName} has only ${quantity} units left in ${shopName}`,
      data: { type: "low-stock", itemName, quantity, shopName },
      sound: settings.soundEnabled,
      ...(Platform.OS === "android" ? { channelId: "low-stock" } : {}),
    },
    trigger: null, // Send immediately
  });
}

/**
 * Send a sale approved notification
 */
export async function sendSaleApprovedNotification(
  itemName: string,
  sellerName: string
): Promise<void> {
  if (Platform.OS === "web" || !Notifications) return;
  const settings = await getNotificationSettings();
  if (!settings.saleApprovalsEnabled) return;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: "✅ Sale Approved",
      body: `${sellerName}'s sale of ${itemName} has been approved`,
      data: { type: "sale-approved", itemName, sellerName },
      sound: settings.soundEnabled,
      ...(Platform.OS === "android" ? { channelId: "sales" } : {}),
    },
    trigger: null,
  });
}

/**
 * Send a sale rejected notification
 */
export async function sendSaleRejectedNotification(
  itemName: string,
  sellerName: string
): Promise<void> {
  if (Platform.OS === "web" || !Notifications) return;
  const settings = await getNotificationSettings();
  if (!settings.saleApprovalsEnabled) return;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: "❌ Sale Rejected",
      body: `${sellerName}'s sale of ${itemName} has been rejected`,
      data: { type: "sale-rejected", itemName, sellerName },
      sound: settings.soundEnabled,
      ...(Platform.OS === "android" ? { channelId: "sales" } : {}),
    },
    trigger: null,
  });
}

/**
 * Send a pending sale notification to manager
 */
export async function sendPendingSaleNotification(
  itemName: string,
  sellerName: string
): Promise<void> {
  if (Platform.OS === "web" || !Notifications) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "🔔 New Sale Pending Review",
      body: `${sellerName} submitted a sale for ${itemName}. Tap to review.`,
      data: { type: "pending-sale", itemName, sellerName },
      sound: true,
      ...(Platform.OS === "android" ? { channelId: "sales" } : {}),
    },
    trigger: null,
  });
}

/**
 * Send notification when a seller adds a new product
 */
export async function sendNewItemAddedNotification(
  itemName: string,
  sellerName: string,
  shopName: string
): Promise<void> {
  if (Platform.OS === "web" || !Notifications) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "📦 New Product Added",
      body: `${sellerName} added '${itemName}' to ${shopName}`,
      data: { type: "new-item", itemName, sellerName, shopName },
      sound: true,
      ...(Platform.OS === "android" ? { channelId: "low-stock" } : {}),
    },
    trigger: null,
  });
}

// ============================================================
// Listener Helpers
// ============================================================

/**
 * Add a listener for notification responses (user taps on notification)
 */
export function addNotificationResponseListener(
  callback: (response: any) => void
): any {
  if (Platform.OS === "web" || !Notifications) return { remove: () => {} };
  return Notifications.addNotificationResponseReceivedListener(callback);
}

/**
 * Add a listener for notifications received while app is in foreground
 */
export function addNotificationReceivedListener(
  callback: (notification: any) => void
): any {
  if (Platform.OS === "web" || !Notifications) return { remove: () => {} };
  return Notifications.addNotificationReceivedListener(callback);
}

/**
 * Get the stored push token
 */
export async function getStoredPushToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/**
 * Clear all delivered notifications
 */
export async function clearAllNotifications(): Promise<void> {
  if (Platform.OS === "web" || !Notifications) return;
  await Notifications.dismissAllNotificationsAsync();
  await Notifications.setBadgeCountAsync(0);
}
