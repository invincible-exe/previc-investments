import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  Alert,
  Animated,
  Switch,
  ActivityIndicator,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Updates from "expo-updates";
import { useAuthStore } from "@/stores/authStore";
import { useShops } from "@/hooks/useShops";
import { GlowButton, GlassCard, FloatingOrbs } from "@/components/UI";
import type { Shop } from "@/types/database";
import {
  getBiometricStatus,
  isBiometricEnabled,
  setBiometricEnabled,
  clearBiometricCredentials,
  authenticateWithBiometrics,
} from "@/services/biometricAuth"

export default function SettingsScreen() {
  const { profile, signOut } = useAuthStore();
  const { shops } = useShops();

  // Biometric state
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabledState] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState("Biometric");

  // Update state
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [currentVersion, setCurrentVersion] = useState("");
  const [lastCheckTime, setLastCheckTime] = useState("");
  const [runtimeVersion, setRuntimeVersion] = useState("");
  const [showDebug, setShowDebug] = useState(false);

  // Animations
  const fadeIn = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeIn, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();

    checkBiometrics();
    checkForUpdates();
  }, []);

  useEffect(() => {
    try {
      setRuntimeVersion(Updates.runtimeVersion ?? "unknown");
    } catch {}
  }, []);

  const checkForUpdates = async () => {
    try {
      if (__DEV__) return; // Skip in dev mode
      const update = await Updates.checkForUpdateAsync();
      setUpdateAvailable(update.isAvailable);
      const version = (update.manifest as any)?.version || (update.manifest as any)?.sdkVersion || "";
      setCurrentVersion(version);
      setLastCheckTime(new Date().toLocaleTimeString());
    } catch (error) {
      console.log("Update check skipped:", error);
    }
  };

  const handleCheckUpdate = async () => {
    setUpdateChecking(true);
    try {
      if (__DEV__) {
        Alert.alert("Dev Mode", "Updates are only available in production builds.");
        return;
      }
      const update = await Updates.checkForUpdateAsync();
      if (update.isAvailable) {
        setUpdateAvailable(true);
        Alert.alert(
          "Update Available",
          "A new version is available. Would you like to download and install it now?",
          [
            { text: "Later", style: "cancel" },
            { text: "Install Now", onPress: handleApplyUpdate },
          ]
        );
      } else {
        Alert.alert("Up to Date", "You are running the latest version.");
      }
    } catch (error) {
      console.log("Update check error:", error);
      Alert.alert("Check Failed", "Could not check for updates. Please try again.");
    } finally {
      setUpdateChecking(false);
    }
  };

  const handleApplyUpdate = async () => {
    setDownloading(true);
    try {
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch (error) {
      setDownloading(false);
      Alert.alert("Download Failed", "Could not download the update. Please try again later.");
    }
  };

  const checkBiometrics = async () => {
    try {
      const status = await getBiometricStatus();
      setBiometricAvailable(status.available);
      setBiometricLabel(status.typeLabel);

      const enabled = await isBiometricEnabled();
      setBiometricEnabledState(enabled);
    } catch (error) {
      console.error("Biometric check failed:", error);
    }
  };

  const handleBiometricToggle = async (value: boolean) => {
    if (value) {
      const result = await authenticateWithBiometrics(
        `Authenticate to enable ${biometricLabel}`
      );
      if (result.success) {
        await setBiometricEnabled(true);
        setBiometricEnabledState(true);
        Alert.alert("Enabled", `${biometricLabel} has been enabled for future logins.`);
      } else {
        Alert.alert("Failed", `Could not enable ${biometricLabel}: ${result.error}`);
      }
    } else {
      await clearBiometricCredentials();
      await setBiometricEnabled(false);
      setBiometricEnabledState(false);
      Alert.alert("Disabled", `${biometricLabel} has been disabled.`);
    }
  };

  const userShop = shops.find((s) => s.id === profile?.shop_id);

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error("Sign out error:", error);
    }
  };

  const roleConfig = {
    manager: {
      color: "#8b5cf6",
      icon: "shield-checkmark" as const,
      label: "Manager",
      description: "Full access to all shops and settings",
    },
    seller: {
      color: "#0ea5e9",
      icon: "person" as const,
      label: "Seller",
      description: "Shop-specific access",
    },
  } as const;

  const role = roleConfig[profile?.role as keyof typeof roleConfig] || roleConfig.seller;

  return (
    <ScrollView
      className="flex-1"
      style={{ backgroundColor: "#0c0c14" }}
      showsVerticalScrollIndicator={false}
    >
      <FloatingOrbs />

      {/* Profile Header */}
      <Animated.View style={{ opacity: fadeIn }}>
        <GlassCard className="mx-4 mt-4 p-6" glowColor={role.color}>
          <View className="flex-row items-center">
            <LinearGradient
              colors={[role.color, `${role.color}99`]}
              style={{
                width: 64,
                height: 64,
                borderRadius: 20,
                alignItems: "center",
                justifyContent: "center",
                shadowColor: role.color,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: 0.4,
                shadowRadius: 12,
              }}
            >
              <Ionicons name={role.icon} size={32} color="white" />
            </LinearGradient>
            <View className="ml-4 flex-1">
              <Text className="text-white text-xl font-bold">
                {profile?.full_name || "User"}
              </Text>
              <View className="flex-row items-center mt-1">
                <View
                  className="px-2 py-0.5 rounded-md"
                  style={{ backgroundColor: `${role.color}20` }}
                >
                  <Text
                    className="text-xs font-semibold"
                    style={{ color: role.color }}
                  >
                    {role.label}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          <Text className="text-gray-500 text-sm mt-4">
            {role.description}
          </Text>
        </GlassCard>
      </Animated.View>

      {/* Shop Info — name only, no location */}
      <Animated.View style={{ opacity: fadeIn }}>
        <GlassCard className="mx-4 mt-4 p-5">
          <View className="flex-row items-center mb-4">
            <Ionicons name="storefront" size={20} color="#0ea5e9" />
            <Text className="text-white font-semibold text-lg ml-3">
              Shop Details
            </Text>
          </View>

          {profile?.role === "manager" ? (
            <View className="space-y-3">
              {shops.map((shop) => (
                <View
                  key={shop.id}
                  className="flex-row items-center p-3 rounded-xl bg-white/5"
                >
                  <View className="w-10 h-10 rounded-xl items-center justify-center bg-blue-500/10">
                    <Ionicons name="storefront" size={20} color="#0ea5e9" />
                  </View>
                  <View className="ml-3 flex-1">
                    <Text className="text-white font-medium">{shop.name}</Text>
                  </View>
                  <Ionicons name="checkmark-circle" size={20} color="#22c55e" />
                </View>
              ))}
            </View>
          ) : (
            <View className="p-3 rounded-xl bg-white/5">
              <View className="flex-row items-center">
                <View className="w-10 h-10 rounded-xl items-center justify-center bg-blue-500/10">
                  <Ionicons name="storefront" size={20} color="#0ea5e9" />
                </View>
                <View className="ml-3">
                  <Text className="text-white font-medium">
                    {userShop?.name || "Unknown Shop"}
                  </Text>
                </View>
              </View>
            </View>
          )}
        </GlassCard>
      </Animated.View>

      {/* App Updates */}
      <Animated.View style={{ opacity: fadeIn }}>
        <GlassCard className="mx-4 mt-4 p-5">
          <View className="flex-row items-center mb-4">
            <Ionicons name="cloud-download" size={20} color="#22c55e" />
            <Text className="text-white font-semibold text-lg ml-3">
              App Updates
            </Text>
          </View>

          {/* OTA Debug Info */}
          {__DEV__ && (
            <View className="mb-4 p-3 rounded-xl bg-yellow-500/10 border border-yellow-500/20">
              <View className="flex-row items-center justify-between mb-2">
                <Text className="text-yellow-400 text-xs font-bold">OTA DEBUG</Text>
                <Text
                  className="text-yellow-400 text-xs"
                  onPress={() => setShowDebug(!showDebug)}
                >
                  {showDebug ? "Hide" : "Show"}
                </Text>
              </View>
              {showDebug && (
                <View className="space-y-1">
                  <Text className="text-gray-400 text-xs">
                    Runtime: {runtimeVersion || "N/A"}
                  </Text>
                  <Text className="text-gray-400 text-xs">
                    Last check: {lastCheckTime || "Never"}
                  </Text>
                  <Text className="text-gray-400 text-xs">
                    Update available: {updateAvailable ? "Yes" : "No"}
                  </Text>
                  <Text className="text-gray-400 text-xs">
                    Branch: production
                  </Text>
                </View>
              )}
            </View>
          )}

          {updateAvailable ? (
            <View>
              <View className="flex-row items-center p-3 rounded-xl bg-green-500/10 mb-3">
                <Ionicons name="arrow-up-circle" size={20} color="#22c55e" />
                <Text className="text-green-400 font-medium ml-2">New version available</Text>
              </View>
              <GlowButton
                title={downloading ? "Installing..." : "Download & Install"}
                icon="download"
                variant="success"
                size="md"
                onPress={handleApplyUpdate}
                loading={downloading}
                disabled={downloading}
              />
            </View>
          ) : (
            <View>
              <View className="flex-row items-center justify-between py-3">
                <View className="flex-1">
                  <Text className="text-white text-sm font-medium">
                    Auto-update on launch
                  </Text>
                  <Text className="text-gray-500 text-xs mt-1">
                    App checks for updates every time it opens
                  </Text>
                </View>
                <Ionicons name="checkmark-circle" size={20} color="#22c55e" />
              </View>
              <GlowButton
                title="Check for Updates"
                icon="refresh"
                variant="ghost"
                size="md"
                onPress={handleCheckUpdate}
                loading={updateChecking}
                disabled={updateChecking}
              />
            </View>
          )}
        </GlassCard>
      </Animated.View>

      {/* Biometric Authentication */}
      {biometricAvailable && (
        <Animated.View style={{ opacity: fadeIn }}>
          <GlassCard className="mx-4 mt-4 p-5">
            <View className="flex-row items-center mb-4">
              <Ionicons name="finger-print" size={20} color="#8b5cf6" />
              <Text className="text-white font-semibold text-lg ml-3">
                {biometricLabel}
              </Text>
            </View>

            <View className="flex-row items-center justify-between py-3">
              <View className="flex-1">
                <Text className="text-white text-sm font-medium">
                  Enable {biometricLabel}
                </Text>
                <Text className="text-gray-500 text-xs mt-1">
                  Use {biometricLabel} for faster sign-in
                </Text>
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={handleBiometricToggle}
                trackColor={{ false: "#374151", true: "#7c3aed" }}
                thumbColor={biometricEnabled ? "#ffffff" : "#9ca3af"}
              />
            </View>
          </GlassCard>
        </Animated.View>
      )}

      {/* Sign Out */}
      <Animated.View style={{ opacity: fadeIn }} className="mx-4 mt-4 mb-8">
        <GlowButton
          title="Sign Out"
          icon="log-out-outline"
          variant="danger"
          size="lg"
          onPress={handleSignOut}
        />
      </Animated.View>

      <View className="h-4" />
    </ScrollView>
  );
}
