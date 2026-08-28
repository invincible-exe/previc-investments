import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Animated,
  Dimensions,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useAuthStore } from "@/stores/authStore";
import { supabase } from "@/lib/supabase";
import { StatusBar } from "expo-status-bar";
import { FloatingOrbs } from "@/components/UI";
import { Ionicons } from "@expo/vector-icons";
import {
  getBiometricStatus,
  authenticateWithBiometrics,
  isBiometricEnabled,
  saveBiometricCredentials,
  getBiometricCredentials,
} from "@/services/biometricAuth";

const { width, height } = Dimensions.get("window");

// Color palette - Uiverse.io retro/brutalist form adapted for dark mode
const COLORS = {
  bg: "#0c0c14",
  card: "#11111b",
  border: "#e2e8f0",
  borderFocused: "#3b82f6",
  shadow: "#e2e8f0",
  text: "#f1f5f9",
  textSub: "#94a3b8",
  inputBg: "#f8fafc",
  inputText: "#0f172a",
  placeholder: "#64748b",
};

export default function LoginScreen({ navigation }: any) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState("Biometric");
  const [biometricLoading, setBiometricLoading] = useState(false);
  const { signIn } = useAuthStore();

  // Animations
  const formScale = useRef(new Animated.Value(0.9)).current;
  const formOpacity = useRef(new Animated.Value(0)).current;
  const titleSlide = useRef(new Animated.Value(-20)).current;
  const inputsSlide = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.spring(titleSlide, {
          toValue: 0,
          friction: 5,
          tension: 40,
          useNativeDriver: true,
        }),
        Animated.timing(formOpacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
      ]),
      Animated.spring(formScale, {
        toValue: 1,
        friction: 5,
        tension: 30,
        useNativeDriver: true,
      }),
      Animated.timing(inputsSlide, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();

    checkBiometricAvailability();
  }, []);

  const checkBiometricAvailability = async () => {
    try {
      const status = await getBiometricStatus();
      setBiometricAvailable(status.available);
      setBiometricLabel(status.typeLabel);

      const enabled = await isBiometricEnabled();
      setBiometricEnabled(enabled);

      // Auto-prompt biometric if enabled and credentials saved
      if (enabled && status.available) {
        const credentials = await getBiometricCredentials();
        if (credentials) {
          // Small delay to let the screen render first
          setTimeout(() => handleBiometricLogin(), 500);
        }
      }
    } catch (error) {
      console.error("Biometric check failed:", error);
    }
  };

  const handleBiometricLogin = async () => {
    setBiometricLoading(true);
    try {
      const result = await authenticateWithBiometrics(
        `Use ${biometricLabel} to sign in`
      );

      if (result.success) {
        const credentials = await getBiometricCredentials();
        if (credentials) {
          const { error } = await signIn(credentials.email, credentials.password);
          if (error) {
            Alert.alert("Login Failed", "Biometric login failed. Please sign in manually.");
          }
        }
      }
    } catch (error) {
      Alert.alert("Error", "Biometric authentication failed");
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert("Error", "Please fill in all fields");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      Alert.alert("Error", "Please enter a valid email address");
      return;
    }

    setLoading(true);
    try {
      const { error } = await signIn(email.trim(), password);
      if (error) {
        Alert.alert("Login Failed", error);
      } else {
        // If biometric is available and not yet enabled, ask to enable it
        if (biometricAvailable && !biometricEnabled) {
          Alert.alert(
            `Enable ${biometricLabel}?`,
            `Would you like to use ${biometricLabel} for faster sign-in next time?`,
            [
              { text: "Not Now", style: "cancel" },
              {
                text: "Enable",
                onPress: async () => {
                  await saveBiometricCredentials(email.trim(), password);
                  await import("@/services/biometricAuth").then((m) =>
                    m.setBiometricEnabled(true)
                  );
                  setBiometricEnabled(true);
                },
              },
            ]
          );
        }
      }
    } catch (err) {
      Alert.alert("Error", "An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      const redirectUrl = Platform.OS === "web"
        ? window.location.origin
        : "previc-investments://";
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl,
        },
      });

      if (error) {
        Alert.alert("Google Sign-In Failed", error.message);
      }
    } catch (err) {
      Alert.alert("Error", "Google sign-in is not available on this device");
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={{ flex: 1, backgroundColor: COLORS.bg }}
    >
      <StatusBar style="light" />
      <FloatingOrbs />

      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 24 }}>
          <Animated.View
            style={{
              opacity: formOpacity,
              transform: [{ scale: formScale }],
            }}
          >
            <View
              style={{
                backgroundColor: COLORS.card,
                borderRadius: 8,
                borderWidth: 3,
                borderColor: COLORS.border,
                shadowColor: COLORS.shadow,
                shadowOffset: { width: 6, height: 6 },
                shadowOpacity: 0.15,
                shadowRadius: 0,
                elevation: 8,
                padding: 28,
              }}
            >
              {/* Title */}
              <Animated.View
                style={{ transform: [{ translateY: titleSlide }], marginBottom: 28 }}
              >
                <Text
                  style={{
                    color: COLORS.text,
                    fontWeight: "900",
                    fontSize: 24,
                    lineHeight: 32,
                  }}
                >
                  Welcome,{"\n"}
                  <Text
                    style={{
                      color: COLORS.textSub,
                      fontWeight: "600",
                      fontSize: 18,
                    }}
                  >
                    sign in to continue
                  </Text>
                </Text>
              </Animated.View>

              {/* Inputs */}
              <Animated.View
                style={{ transform: [{ translateY: inputsSlide }] }}
              >
                <View style={{ marginBottom: 16 }}>
                  <TextInput
                    style={{
                      width: "100%",
                      height: 48,
                      borderRadius: 8,
                      borderWidth: 3,
                      borderColor: COLORS.border,
                      backgroundColor: COLORS.inputBg,
                      shadowColor: COLORS.shadow,
                      shadowOffset: { width: 4, height: 4 },
                      shadowOpacity: 0.12,
                      shadowRadius: 0,
                      elevation: 4,
                      fontSize: 15,
                      fontWeight: "600",
                      color: COLORS.inputText,
                      paddingHorizontal: 14,
                    }}
                    placeholder="Email"
                    placeholderTextColor={COLORS.placeholder}
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                  />
                </View>

                <View style={{ marginBottom: 20 }}>
                  <TextInput
                    style={{
                      width: "100%",
                      height: 48,
                      borderRadius: 8,
                      borderWidth: 3,
                      borderColor: COLORS.border,
                      backgroundColor: COLORS.inputBg,
                      shadowColor: COLORS.shadow,
                      shadowOffset: { width: 4, height: 4 },
                      shadowOpacity: 0.12,
                      shadowRadius: 0,
                      elevation: 4,
                      fontSize: 15,
                      fontWeight: "600",
                      color: COLORS.inputText,
                      paddingHorizontal: 14,
                    }}
                    placeholder="Password"
                    placeholderTextColor={COLORS.placeholder}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoComplete="password"
                  />
                </View>
              </Animated.View>

              {/* Biometric Login Button */}
              {biometricAvailable && biometricEnabled && (
                <TouchableOpacity
                  onPress={handleBiometricLogin}
                  disabled={biometricLoading}
                  activeOpacity={0.7}
                  style={{
                    width: "100%",
                    height: 50,
                    borderRadius: 8,
                    borderWidth: 3,
                    borderColor: "#8b5cf6",
                    backgroundColor: "rgba(139,92,246,0.1)",
                    alignItems: "center",
                    justifyContent: "center",
                    flexDirection: "row",
                    marginBottom: 16,
                  }}
                >
                  {biometricLoading ? (
                    <ActivityIndicator size="small" color="#8b5cf6" />
                  ) : (
                    <>
                      <Text
                        style={{
                          color: "#8b5cf6",
                          fontSize: 16,
                          fontWeight: "700",
                          marginRight: 8,
                        }}
                      >
                        {biometricLabel === "Face ID"
                          ? "Face ID"
                          : biometricLabel === "Touch ID"
                          ? "Touch ID"
                          : biometricLabel === "Fingerprint"
                          ? "Fingerprint"
                          : "Biometric"}
                      </Text>
                      <Text style={{ color: "#8b5cf6", fontSize: 18 }}>🔐</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {/* Social Login — Google only */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 28,
                }}
              >
                <Text
                  style={{
                    color: COLORS.textSub,
                    fontSize: 13,
                    fontWeight: "600",
                    marginRight: 12,
                  }}
                >
                  or sign in with
                </Text>

                <TouchableOpacity
                  onPress={handleGoogleSignIn}
                  disabled={googleLoading}
                  activeOpacity={0.7}
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 100,
                    borderWidth: 3,
                    borderColor: COLORS.border,
                    backgroundColor: COLORS.inputBg,
                    shadowColor: COLORS.shadow,
                    shadowOffset: { width: 4, height: 4 },
                    shadowOpacity: 0.12,
                    shadowRadius: 0,
                    elevation: 4,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {googleLoading ? (
                    <ActivityIndicator size="small" color={COLORS.inputText} />
                  ) : (
                    <Ionicons name="logo-google" size={22} color="#4285F4" />
                  )}
                </TouchableOpacity>
              </View>

              {/* Sign In Button */}
              <TouchableOpacity
                onPress={handleLogin}
                disabled={loading}
                activeOpacity={0.7}
                style={{
                  width: "100%",
                  height: 50,
                  borderRadius: 8,
                  borderWidth: 3,
                  borderColor: COLORS.border,
                  backgroundColor: COLORS.inputBg,
                  shadowColor: COLORS.shadow,
                  shadowOffset: { width: 4, height: 4 },
                  shadowOpacity: 0.12,
                  shadowRadius: 0,
                  elevation: 4,
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "row",
                }}
              >
                {loading ? (
                  <ActivityIndicator size="small" color={COLORS.inputText} />
                ) : (
                  <>
                    <Text
                      style={{
                        color: COLORS.inputText,
                        fontSize: 17,
                        fontWeight: "700",
                      }}
                    >
                      Let's go
                    </Text>
                    <Text
                      style={{
                        color: COLORS.inputText,
                        fontSize: 18,
                        fontWeight: "700",
                        marginLeft: 6,
                      }}
                    >
                      →
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </Animated.View>


        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}


